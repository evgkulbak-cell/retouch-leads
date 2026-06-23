import type { LeadLanguage, RawLead } from "../types.js";
import { htmlToText } from "../connectors/html.js";

export interface EmailLeadInput {
  subject: string;
  text?: string;
  html?: string;
  from?: string;
  date?: string;
  receivedAt?: string;
  messageId?: string;
  url?: string;
  provider?: string;
  sourceId?: string;
  languageHint?: LeadLanguage;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface EmailIngestBatch {
  items: EmailLeadInput[];
}

export type EmailIngestPayload = EmailLeadInput | EmailIngestBatch;

const defaultSourceId = "email-alert-ingest";

type NormalizedDate = {
  postedAt: string;
  known: boolean;
  source: "email_date" | "received_at" | "ingested_at" | "ingested_at_unknown";
};

type EmailNormalizeOptions = {
  assumeMissingDateFresh?: boolean;
};

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function normalizeProvider(value: string | undefined): string | undefined {
  const normalized = value?.trim().toLowerCase();

  if (!normalized) {
    return undefined;
  }

  if (normalized.includes("upwork")) {
    return "upwork";
  }

  if (normalized.includes("fiverr")) {
    return "fiverr";
  }

  if (normalized.includes("linkedin")) {
    return "linkedin";
  }

  if (normalized.includes("indeed")) {
    return "indeed";
  }

  if (normalized.includes("google")) {
    return "google-alerts";
  }

  if (normalized.includes("jooble")) {
    return "jooble";
  }

  return slug(normalized);
}

function detectProvider(input: EmailLeadInput, combinedText: string): string {
  const explicit = normalizeProvider(input.provider);

  if (explicit) {
    return explicit;
  }

  const haystack = `${input.from ?? ""}\n${input.subject}\n${combinedText}`.toLowerCase();

  for (const [needle, provider] of [
    ["upwork", "upwork"],
    ["fiverr", "fiverr"],
    ["linkedin", "linkedin"],
    ["indeed", "indeed"],
    ["google alerts", "google-alerts"],
    ["google alert", "google-alerts"],
    ["jooble", "jooble"]
  ] as const) {
    if (haystack.includes(needle)) {
      return provider;
    }
  }

  return "email-alert";
}

function parsedDate(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function normalizeDate(input: EmailLeadInput, options: Required<EmailNormalizeOptions>): NormalizedDate {
  const emailDate = parsedDate(input.date);

  if (emailDate) {
    return { postedAt: emailDate, known: true, source: "email_date" };
  }

  const receivedAt = parsedDate(input.receivedAt);

  if (receivedAt) {
    return { postedAt: receivedAt, known: true, source: "received_at" };
  }

  if (options.assumeMissingDateFresh) {
    return { postedAt: new Date().toISOString(), known: true, source: "ingested_at" };
  }

  return { postedAt: new Date().toISOString(), known: false, source: "ingested_at_unknown" };
}

function normalizeOptions(options: EmailNormalizeOptions = {}): Required<EmailNormalizeOptions> {
  return {
    assumeMissingDateFresh:
      options.assumeMissingDateFresh ?? process.env.EMAIL_INGEST_MISSING_DATE_IS_FRESH !== "false"
  };
}

function normalizeTitle(subject: string): string {
  return subject
    .replace(/\s+/g, " ")
    .replace(/^\s*(re|fw|fwd)\s*:\s*/i, "")
    .replace(/^\s*(new\s+)?((upwork|fiverr|indeed|linkedin)\s+)?(job\s+alert|jobs?\s+alert|brief\s+alert|lead\s+alert|google\s+alert|job\s+digest|new\s+briefs?)\s*[:\-–]\s*/i, "")
    .replace(/^["'«»]+|["'«»]+$/g, "")
    .trim()
    .slice(0, 180);
}

function stripTrackingWrapper(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);

    for (const key of ["q", "url", "u", "target", "redirect", "redirectUrl"]) {
      const nested = parsed.searchParams.get(key);

      if (nested?.startsWith("http")) {
        return nested;
      }
    }
  } catch {
    return rawUrl;
  }

  return rawUrl;
}

function cleanupUrl(rawUrl: string): string | undefined {
  const withoutEntities = rawUrl
    .replaceAll("&amp;", "&")
    .replace(/[),.;\]}]+$/g, "")
    .trim();

  if (!withoutEntities.startsWith("http")) {
    return undefined;
  }

  try {
    const url = new URL(stripTrackingWrapper(withoutEntities));
    const text = `${url.hostname}${url.pathname}${url.search}`.toLowerCase();

    if (
      /unsubscribe|preferences|privacy|terms|login|signin|sign-in|mail\.google\.com|accounts\.google\.com/.test(text)
    ) {
      return undefined;
    }

    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith("utm_") || key === "fbclid" || key === "gclid") {
        url.searchParams.delete(key);
      }
    }

    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}

function extractUrls(input: EmailLeadInput): string[] {
  const candidates = [
    input.url,
    ...[input.text, input.html]
      .filter((value): value is string => Boolean(value))
      .flatMap((value) => value.match(/https?:\/\/[^\s<>"']+/gi) ?? [])
  ];

  return [...new Set(candidates.map((url) => (url ? cleanupUrl(url) : undefined)).filter((url): url is string => Boolean(url)))];
}

function textBody(input: EmailLeadInput): string {
  return [input.text, input.html ? htmlToText(input.html) : undefined]
    .filter((value): value is string => Boolean(value?.trim()))
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeEmail(input: EmailLeadInput, index: number, options: Required<EmailNormalizeOptions>): RawLead {
  const body = textBody(input) || input.subject;
  const provider = detectProvider(input, body);
  const date = normalizeDate(input, options);
  const urls = extractUrls(input);
  const url = urls[0];
  const title = normalizeTitle(input.subject) || input.subject.trim();
  const externalId = input.messageId?.trim() || url || `${provider}:${title}:${date.postedAt}:${index}`;

  return {
    sourceId: input.sourceId?.trim() || defaultSourceId,
    externalId,
    title,
    body: body.slice(0, 6000),
    url,
    author: input.from,
    postedAt: date.postedAt,
    languageHint: input.languageHint,
    metadata: {
      ...input.metadata,
      ingest: "email",
      source: "email-alert",
      provider,
      messageId: input.messageId?.trim() || null,
      postedAtKnown: date.known,
      postedAtSource: date.source,
      extractedUrlCount: urls.length
    }
  };
}

export function normalizeEmailIngestPayload(payload: EmailIngestPayload, options?: EmailNormalizeOptions): RawLead[] {
  const items = "items" in payload ? payload.items : [payload];
  const normalizedOptions = normalizeOptions(options);
  return items.map((item, index) => normalizeEmail(item, index, normalizedOptions));
}
