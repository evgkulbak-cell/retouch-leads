import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type TalentComJob = {
  id?: string;
  source_title?: string;
  distilled_title?: string;
  source_link?: string;
  source_location?: string;
  source_jobdesc_text?: string;
  enrich_company_name?: string;
  enrich_geo_remote?: string;
  enrich_jobtype?: string[];
  enrich_salary_currency?: string;
  enrich_salary_min?: number;
  enrich_salary_max?: number;
  enrich_salary_type?: string;
  show_salary_on_front?: boolean;
  system_date_found?: string;
};

const queries = ["photo retoucher", "digital retoucher", "retouching", "photo editor"];
const directRetoucherTitlePattern =
  /\b(?:photo\s+retoucher|digital\s+retoucher|senior\s+retoucher|lead\s+retoucher|junior\s+retoucher|retoucher)\b/i;
const photoEditorTitlePattern = /\bphoto\s+editor\b/i;
const bodyRetouchPattern =
  /\b(?:retouch(?:er|ing)?|post[-\s]?production|color\s+correction|photoshop|lightroom|image\s+editing|photo\s+editing|background\s+removal|clipping\s+path|e[-\s]?commerce\s+(?:photo|image)|product\s+(?:photo|image))\b/i;
const noisyTitlePattern =
  /\b(?:photo\s+booth|photo\s+lab|photo\s+technician|photo\s+specialist|photo\s+sales|photo\s+retail|retail\s+associate|vehicle\s+photo|photographer|publicist|project\s+manager|producer|coordinator|director|graphic\s+designer|multimedia|video|image\s+review|image\s+scientist|image\s+processing\s+engineer)\b/i;
const maxLeadAgeMs = 90 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 5 * 60 * 1000;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function searchUrl(query: string): string {
  const url = new URL("https://www.talent.com/jobs");
  url.searchParams.set("k", query);
  url.searchParams.set("l", "remote");
  return url.toString();
}

function decodeFlightEscapes(value: string): string {
  return value
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\\"/g, "\"")
    .replace(/\\\//g, "/")
    .replace(/\\n/g, " ")
    .replace(/\\r/g, " ")
    .replace(/\\t/g, " ");
}

function extractJsonArrayAfterKey(value: string, key: string): string | undefined {
  const keyIndex = value.indexOf(key);

  if (keyIndex < 0) {
    return undefined;
  }

  const start = value.indexOf("[", keyIndex);

  if (start < 0) {
    return undefined;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < value.length; index += 1) {
    const char = value[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === "\"") {
        inString = false;
      }
      continue;
    }

    if (char === "\"") {
      inString = true;
    } else if (char === "[") {
      depth += 1;
    } else if (char === "]") {
      depth -= 1;

      if (depth === 0) {
        return value.slice(start, index + 1);
      }
    }
  }

  return undefined;
}

export function parseTalentComJobs(html: string): TalentComJob[] {
  const jobs = new Map<string, TalentComJob>();
  let searchFrom = 0;

  while (searchFrom < html.length) {
    const escapedIndex = html.indexOf("\\\"jobs\\\":[", searchFrom);
    const plainIndex = html.indexOf("\"jobs\":[", searchFrom);
    const indexes = [escapedIndex, plainIndex].filter((index) => index >= 0);

    if (indexes.length === 0) {
      break;
    }

    const index = Math.min(...indexes);
    const chunk = html.slice(Math.max(0, index - 200));
    const decoded = chunk.includes("\\\"jobs\\\":[") ? decodeFlightEscapes(chunk) : chunk;
    const arrayJson = extractJsonArrayAfterKey(decoded, "\"jobs\"");

    if (arrayJson) {
      try {
        const parsed = JSON.parse(arrayJson) as TalentComJob[];

        for (const job of parsed) {
          if (job.id) {
            jobs.set(job.id, job);
          }
        }
      } catch {
        // Talent.com embeds jobs in Next.js flight chunks; malformed chunks are ignored.
      }
    }

    searchFrom = index + 10;
  }

  return [...jobs.values()];
}

function parsePostedAt(value: string | undefined): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function isRecent(postedAt: string, nowMs: number): boolean {
  return nowMs - Date.parse(postedAt) <= maxLeadAgeMs;
}

function salary(job: TalentComJob): string | undefined {
  if (!job.show_salary_on_front || !job.enrich_salary_currency) {
    return undefined;
  }

  const min = Number(job.enrich_salary_min ?? 0);
  const max = Number(job.enrich_salary_max ?? 0);

  if (min <= 0 && max <= 0) {
    return undefined;
  }

  const type = job.enrich_salary_type ? ` ${job.enrich_salary_type}` : "";
  const currency = job.enrich_salary_currency;

  if (min > 0 && max > 0 && min !== max) {
    return `${currency} ${min}-${max}${type}`;
  }

  return `${currency} ${Math.max(min, max)}${type}`;
}

function isRelevant(job: TalentComJob): boolean {
  const title = clean(job.source_title ?? job.distilled_title);
  const body = clean(job.source_jobdesc_text);

  if (!title || noisyTitlePattern.test(title)) {
    return false;
  }

  if (directRetoucherTitlePattern.test(title)) {
    return true;
  }

  return photoEditorTitlePattern.test(title) && bodyRetouchPattern.test(body);
}

export function talentComJobToLead(
  job: TalentComJob,
  query = "photo retoucher",
  nowMs = Date.now()
): RawLead | undefined {
  const title = clean(job.source_title ?? job.distilled_title);
  const bodyText = clean(job.source_jobdesc_text);
  const date = parsePostedAt(job.system_date_found);
  const remote = clean(job.enrich_geo_remote);
  const url = job.source_link
    ? absoluteUrl(job.source_link, "https://www.talent.com")
    : job.id
      ? `https://www.talent.com/view?id=${encodeURIComponent(job.id)}`
      : undefined;

  if (
    !job.id ||
    !title ||
    !url ||
    /^no|false$/i.test(remote) ||
    !date.known ||
    !isRecent(date.postedAt, nowMs) ||
    !isRelevant(job)
  ) {
    return undefined;
  }

  const jobTypes = job.enrich_jobtype?.map(clean).filter(Boolean).join(", ") || undefined;
  const location = clean(job.source_location);
  const details = [
    job.enrich_company_name ? `Company: ${clean(job.enrich_company_name)}` : undefined,
    location ? `Location: ${location}` : undefined,
    remote ? `Remote: ${remote}` : undefined,
    jobTypes ? `Type: ${jobTypes}` : undefined,
    bodyText
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "talentcom-photo-jobs",
    externalId: job.id,
    title,
    body: details || title,
    url,
    author: clean(job.enrich_company_name) || undefined,
    budget: salary(job),
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "talent.com",
      query,
      postedAtKnown: true,
      location: location || null,
      remote: remote || null,
      jobType: jobTypes ?? null,
      requiresWorkAuthorizationCheck: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const talentComConnector: LeadConnector = {
  source: {
    id: "talentcom-photo-jobs",
    title: "Talent.com photo jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичная Talent.com remote search выдача из Next.js flight data по retoucher/photo editor ключам",
    notes:
      "EN job-board слой. Импортируем только карточки с известной свежей system_date_found и прямым retoucher/photo-editing сигналом; photo booth/sales/technician/photographer/video шум отсекается."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();
    const errors: string[] = [];

    for (const query of queries) {
      try {
        const response = await fetch(searchUrl(query), {
          signal: AbortSignal.timeout(15_000),
          headers: {
            "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
            "Accept-Language": "en-US,en;q=0.9"
          }
        });

        if (!response.ok) {
          throw new Error(`Talent.com ${response.status}`);
        }

        for (const job of parseTalentComJobs(await response.text())) {
          const lead = talentComJobToLead(job, query);

          if (lead) {
            leads.set(lead.externalId, lead);
          }
        }
      } catch (error) {
        errors.push(`${query}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    lastFetchAt = Date.now();

    if (leads.size === 0 && errors.length > 0) {
      if (cachedLeads.length > 0) {
        return cachedLeads;
      }

      throw new Error(`Talent.com fetch failed: ${errors.join("; ")}`);
    }

    if (leads.size > 0) {
      cachedLeads = [...leads.values()];
    }

    return cachedLeads;
  }
};
