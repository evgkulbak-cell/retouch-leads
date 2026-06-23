import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, decodeHtml, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

export type IfYouCouldListJob = {
  id: string;
  title: string;
  company?: string;
  location?: string;
  level?: string;
  contractType?: string;
  salary?: string;
  url: string;
};

export type IfYouCouldDetail = {
  description?: string;
  datePosted?: string;
  validThrough?: string;
  applyText?: string;
};

const baseUrl = "https://www.ifyoucouldjobs.com";
const sourceId = "ifyoucould-retoucher-jobs";
const queries = ["retoucher", "photo retoucher", "photo editor", "photoshop"];
const maxLeadAgeMs = 90 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 10 * 60 * 1000;
const directTitlePattern = /\b(?:senior\s+|mid(?:dle)?\s+|junior\s+)?(?:photo\s+|digital\s+|image\s+)?retoucher\b|\bphoto\s+editor\b/i;
const bodyRetouchPattern =
  /\b(?:retouch(?:er|ing)?|post[-\s]?production|colour\s+grading|color\s+grading|photoshop|capture\s+one|compositing|image\s+reconstruction|photographic\s+disciplines|fashion\s+and\s+commercial)\b/i;
const remotePattern = /\b(?:remote|work\s+from\s+home|fully\s+remote|anywhere|worldwide|global)\b/i;
const onSitePattern = /\b(?:on[-\s]?site|based\s+at\s+our\s+.+?\s+studio|based\s+in\s+.+?\s+studio)\b/i;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function textFromTag(block: string, tag: string, className?: string): string | undefined {
  const classPart = className ? `[^>]*class=["'][^"']*${className}[^"']*["'][^>]*` : "[^>]*";
  return clean(block.match(new RegExp(`<${tag}${classPart}>([\\s\\S]*?)<\\/${tag}>`, "i"))?.[1]);
}

function jobIdFromUrl(url: string): string {
  return url.replace(/\/$/, "").split("/").at(-1) ?? url;
}

function searchUrl(query: string): string {
  const url = new URL("/jobs", baseUrl);
  url.searchParams.set("search", query);
  return url.toString();
}

function parseJobPostingJsonLd(html: string): Record<string, unknown> | undefined {
  for (const match of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(decodeHtml(match[1].trim())) as unknown;

      if (parsed && typeof parsed === "object" && (parsed as Record<string, unknown>)["@type"] === "JobPosting") {
        return parsed as Record<string, unknown>;
      }
    } catch {
      continue;
    }
  }

  return undefined;
}

function firstString(value: unknown): string | undefined {
  return typeof value === "string" ? clean(value) : undefined;
}

function normalizeDate(value?: string): string | undefined {
  if (!value) {
    return undefined;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function isFresh(postedAt: string): boolean {
  return Date.now() - Date.parse(postedAt) <= maxLeadAgeMs;
}

function descriptionFromPage(html: string): string | undefined {
  const text = clean(html);
  const match = text.match(/Job Description\s+([\s\S]*?)\s+JOB\s+#/i);
  return match ? clean(match[1]) : undefined;
}

function applyTextFromPage(html: string): string | undefined {
  const text = clean(html);
  const match = text.match(/How to apply\s+([\s\S]*?)\s+JOB\s+#/i);
  return match ? clean(match[1]) : undefined;
}

function isRemoteFit(job: IfYouCouldListJob, detail: IfYouCouldDetail): boolean {
  const haystack = [job.location, detail.description, detail.applyText].filter(Boolean).join(" ");

  if (remotePattern.test(haystack)) {
    return true;
  }

  if (process.env.IFYOUCOULD_INCLUDE_HYBRID === "true" && /\bhybrid\b/i.test(job.location ?? "")) {
    return true;
  }

  return false;
}

export function parseIfYouCouldJobs(html: string): IfYouCouldListJob[] {
  const jobs: IfYouCouldListJob[] = [];

  for (const block of html.matchAll(/<article[^>]+class=["'][^"']*\bjob-item\b[^"']*["'][\s\S]*?<\/article>/gi)) {
    const card = block[0];
    const href = card.match(/<a[^>]+class=["'][^"']*\bjob-link\b[^"']*["'][^>]+href=["']([^"']+)["']/i)?.[1];
    const title = textFromTag(card, "h2", "heading-2");

    if (!href || !title) {
      continue;
    }

    const values = [...card.matchAll(/<dd[^>]*>([\s\S]*?)<\/dd>/gi)].map((match) => clean(match[1]));
    const url = absoluteUrl(href, baseUrl);

    jobs.push({
      id: jobIdFromUrl(url),
      title,
      company: textFromTag(card, "h3", "subtitle-2"),
      location: values[0],
      level: values[1],
      contractType: values[2],
      salary: values[3],
      url
    });
  }

  return jobs;
}

export function parseIfYouCouldDetail(html: string): IfYouCouldDetail {
  const jsonLd = parseJobPostingJsonLd(html);

  return {
    description: firstString(jsonLd?.description) ?? descriptionFromPage(html),
    datePosted: normalizeDate(firstString(jsonLd?.datePosted)),
    validThrough: normalizeDate(firstString(jsonLd?.validThrough)),
    applyText: applyTextFromPage(html)
  };
}

export function ifYouCouldJobToLead(job: IfYouCouldListJob, detail: IfYouCouldDetail): RawLead | undefined {
  const body = [
    detail.description,
    detail.applyText ? `How to apply: ${detail.applyText}` : undefined,
    job.level ? `Level: ${job.level}` : undefined,
    job.contractType ? `Contract: ${job.contractType}` : undefined,
    job.location ? `Location: ${job.location}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const haystack = [job.title, body].join(" ");

  if (!directTitlePattern.test(job.title) || !bodyRetouchPattern.test(haystack)) {
    return undefined;
  }

  if (!isRemoteFit(job, detail) || onSitePattern.test([job.location, detail.description].filter(Boolean).join(" "))) {
    return undefined;
  }

  if (!detail.datePosted || !isFresh(detail.datePosted)) {
    return undefined;
  }

  const lead: RawLead = {
    sourceId,
    externalId: job.id,
    title: job.title,
    body: body || job.title,
    url: job.url,
    author: job.company,
    budget: job.salary && !/undisclosed/i.test(job.salary) ? job.salary : undefined,
    deadline: detail.validThrough,
    postedAt: detail.datePosted,
    languageHint: "en",
    metadata: {
      source: "ifyoucouldjobs",
      postedAtKnown: true,
      location: job.location ?? null,
      level: job.level ?? null,
      contractType: job.contractType ?? null,
      salary: job.salary ?? null,
      includeHybrid: process.env.IFYOUCOULD_INCLUDE_HYBRID === "true"
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

async function fetchHtml(url: string): Promise<string> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });

  if (!response.ok) {
    throw new Error(`If You Could ${response.status}`);
  }

  return response.text();
}

export const ifYouCouldConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "If You Could retoucher jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичный HTML If You Could Jobs по retoucher/photo ключам + JobPosting JSON-LD detail",
    notes:
      "EN creative job-board слой. Импортируем только прямые retoucher/photo editor роли с известной датой и remote-сигналом; on-site роли вроде текущей London Senior Retoucher отсекаются."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();
    const errors: Error[] = [];

    for (const query of queries) {
      try {
        for (const job of parseIfYouCouldJobs(await fetchHtml(searchUrl(query)))) {
          try {
            const lead = ifYouCouldJobToLead(job, parseIfYouCouldDetail(await fetchHtml(job.url)));

            if (lead) {
              leads.set(lead.externalId, lead);
            }
          } catch (error) {
            errors.push(error instanceof Error ? error : new Error(String(error)));
          }
        }
      } catch (error) {
        errors.push(error instanceof Error ? error : new Error(String(error)));
      }
    }

    if (leads.size === 0 && errors.length === queries.length && cachedLeads.length > 0) {
      return cachedLeads;
    }

    if (leads.size === 0 && errors.length >= queries.length * 2) {
      throw errors[0];
    }

    cachedLeads = [...leads.values()];
    lastFetchAt = Date.now();
    return cachedLeads;
  }
};
