import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type MediabistroJob = {
  id: string;
  title: string;
  company?: string;
  relativeDate?: string;
  location?: string;
  salary?: string;
  description?: string;
  url: string;
};

const queries = ["retoucher", "photo retoucher", "photo editor retoucher"];
const directRetoucherTitlePattern = /\b(?:photo[-\s/]*)?retoucher\b/i;
const photoEditorTitlePattern = /\bphoto\s+editor\b/i;
const bodyRetouchPattern =
  /\b(?:retouch(?:er|ing|ed)?|photo\s+editing|color\s+correction|photoshop|lightroom|post[-\s]?production|e[-\s]?commerce|product\s+(?:photo|image)|raw\s+images?)\b/i;
const noisyTitlePattern =
  /\b(?:video|photographer|photo\s+booth|photo\s+lab|photo\s+technician|photo\s+sales|publicist|producer|director|manager|coordinator)\b/i;
const maxLeadAgeMs = 90 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 5 * 60 * 1000;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function searchUrl(query: string): string {
  const url = new URL("https://www.mediabistro.com/jobs");
  url.searchParams.set("keyword", query);
  return url.toString();
}

function firstMatch(value: string, pattern: RegExp): string | undefined {
  return value.match(pattern)?.[1];
}

function externalId(url: string): string {
  return url.match(/\/jobs\/(\d+)-/)?.[1] ?? url;
}

export function mediabistroRelativeDateToIso(value: string | undefined, nowMs = Date.now()): {
  postedAt: string;
  known: boolean;
} {
  const normalized = clean(value).toLowerCase();
  let offsetMs: number | undefined;

  if (!normalized) {
    offsetMs = undefined;
  } else if (/\b(?:today|just posted|just now)\b/.test(normalized)) {
    offsetMs = 0;
  } else if (/\byesterday\b/.test(normalized)) {
    offsetMs = 24 * 60 * 60 * 1000;
  } else {
    const amount = Number(normalized.match(/\b(\d+)\b/)?.[1] ?? 1);

    if (/\bminutes?\s+ago\b/.test(normalized)) {
      offsetMs = amount * 60 * 1000;
    } else if (/\bhours?\s+ago\b/.test(normalized)) {
      offsetMs = amount * 60 * 60 * 1000;
    } else if (/\bdays?\s+ago\b/.test(normalized)) {
      offsetMs = amount * 24 * 60 * 60 * 1000;
    } else if (/\bweeks?\s+ago\b/.test(normalized)) {
      offsetMs = amount * 7 * 24 * 60 * 60 * 1000;
    } else if (/\bmonths?\s+ago\b/.test(normalized)) {
      offsetMs = amount * 30 * 24 * 60 * 60 * 1000;
    }
  }

  if (offsetMs === undefined || !Number.isFinite(offsetMs)) {
    return { postedAt: new Date(nowMs).toISOString(), known: false };
  }

  return { postedAt: new Date(nowMs - offsetMs).toISOString(), known: true };
}

export function parseMediabistroJobs(html: string): MediabistroJob[] {
  const jobs: MediabistroJob[] = [];

  for (const chunk of html
    .split(/<a\s+class="group\s+block/g)
    .slice(1)
    .map((item) => `<a class="group block${item.split("</a></li>")[0]}</a>`)) {
    const href = firstMatch(chunk, /\shref="([^"]*\/jobs\/\d+[^"]*)"/);
    const title = firstMatch(chunk, /<h3\b[^>]*>([\s\S]*?)<\/h3>/i);

    if (!href || !title) {
      continue;
    }

    const beforeTitle = chunk.split(/<h3\b/i)[0] ?? chunk;
    const company = firstMatch(beforeTitle, /<p\b[^>]*font-semibold[^>]*>([\s\S]*?)<\/p>/i);
    const relativeDate = firstMatch(beforeTitle, /<p\b[^>]*text-muted-foreground[^>]*>([\s\S]*?)<\/p>/i);
    const salary = firstMatch(
      chunk,
      /<\/h3>\s*<p\b[^>]*mt-2[^>]*truncate[^>]*font-semibold[^>]*>([\s\S]*?)<\/p>/i
    );
    const location = firstMatch(
      chunk,
      /#map-pin[\s\S]*?<p\b[^>]*text-sm[^>]*truncate[^>]*>([\s\S]*?)<\/p>/i
    );
    const descriptions = [...chunk.matchAll(/<p\b[^>]*line-clamp-2[^>]*text-muted-foreground[^>]*>([\s\S]*?)<\/p>/gi)];
    const description = descriptions.at(-1)?.[1];
    const url = absoluteUrl(href, "https://www.mediabistro.com");

    jobs.push({
      id: externalId(url),
      title: clean(title),
      company: clean(company) || undefined,
      relativeDate: clean(relativeDate) || undefined,
      location: clean(location) || undefined,
      salary: clean(salary) || undefined,
      description: clean(description) || undefined,
      url
    });
  }

  return jobs;
}

function isRecent(postedAt: string, nowMs: number): boolean {
  return nowMs - Date.parse(postedAt) <= maxLeadAgeMs;
}

function isRelevant(job: MediabistroJob): boolean {
  if (!job.title || noisyTitlePattern.test(job.title)) {
    return false;
  }

  if (directRetoucherTitlePattern.test(job.title)) {
    return true;
  }

  return photoEditorTitlePattern.test(job.title) && bodyRetouchPattern.test(job.description ?? "");
}

export function mediabistroJobToLead(
  job: MediabistroJob,
  query = "retoucher",
  nowMs = Date.now()
): RawLead | undefined {
  const date = mediabistroRelativeDateToIso(job.relativeDate, nowMs);

  if (!date.known || !isRecent(date.postedAt, nowMs) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    job.company ? `Company: ${job.company}` : undefined,
    job.location ? `Location: ${job.location}` : undefined,
    job.description
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "mediabistro-photo-jobs",
    externalId: job.id,
    title: job.title,
    body: body || job.title,
    url: job.url,
    author: job.company,
    budget: job.salary,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "mediabistro",
      query,
      postedAtKnown: true,
      relativeDate: job.relativeDate ?? null,
      location: job.location ?? null,
      requiresWorkAuthorizationCheck: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const mediabistroConnector: LeadConnector = {
  source: {
    id: "mediabistro-photo-jobs",
    title: "Mediabistro photo jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичная Mediabistro job search выдача по retoucher/photo editor ключам",
    notes:
      "EN job-board слой. Импортируем только вакансии с известной относительной датой и прямым retoucher/photo-editing сигналом; photographer/video/producer/manager шум отсекается."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      const response = await fetch(searchUrl(query), {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
          "Accept-Language": "en-US,en;q=0.9"
        }
      });

      if (!response.ok) {
        throw new Error(`Mediabistro ${response.status}`);
      }

      for (const job of parseMediabistroJobs(await response.text())) {
        const lead = mediabistroJobToLead(job, query);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    cachedLeads = [...leads.values()];
    lastFetchAt = Date.now();
    return cachedLeads;
  }
};
