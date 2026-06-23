import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type WorkingNomadsJob = {
  url?: string;
  title?: string;
  description?: string;
  company_name?: string;
  category_name?: string;
  tags?: string;
  location?: string;
  pub_date?: string;
};

const sourceUrl = "https://www.workingnomads.com/api/exposed_jobs/";
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 60 * 60 * 1000;
let lastFetchAt = 0;

const directTitlePattern =
  /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|retoucher|photo\s+editor|image\s+editor|lightroom\s+editor|wedding\s+photo\s+editor|real\s+estate\s+photo\s+editor|ecommerce\s+photo\s+editor|product\s+photo\s+editor|digital\s+imaging\s+artist)\b/i;
const supportingPhotoPattern =
  /\b(?:photo\s+retouch|photo\s+editing|image\s+editing|retouching|lightroom|photoshop|color\s+correction|background\s+removal|clipping\s+path|product\s+photos?|ecommerce\s+photos?|wedding\s+photos?|real\s+estate\s+photos?|digital\s+imaging)\b/i;
const noisePattern =
  /\b(?:video|reels?|motion\s+graphics?|photographer|photography\s+lead|photo\s+collection|photo\s+library|data\s+annotation|ai\s+trainer|graphic\s+designer|product\s+designer|ux|ui)\b/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: string): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function externalId(job: WorkingNomadsJob): string | undefined {
  return job.url?.match(/\/job\/go\/([^/]+)/)?.[1] ?? job.url;
}

function isRelevant(job: WorkingNomadsJob): boolean {
  const title = clean(job.title);
  const text = [title, job.description, job.tags, job.category_name].filter(Boolean).join(" ");

  if (noisePattern.test(title)) {
    return false;
  }

  return directTitlePattern.test(title) || (directTitlePattern.test(text) && supportingPhotoPattern.test(text));
}

export function workingNomadsJobToLead(job: WorkingNomadsJob): RawLead | undefined {
  const id = externalId(job);
  const date = parseDate(job.pub_date);
  const title = clean(job.title);

  if (!id || !job.url || !title || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    clean(job.description),
    job.tags ? `Tags: ${clean(job.tags)}` : undefined,
    job.category_name ? `Category: ${clean(job.category_name)}` : undefined,
    job.location ? `Location: ${clean(job.location)}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "workingnomads-photo-jobs",
    externalId: id,
    title,
    body: body || title,
    url: job.url,
    author: clean(job.company_name) || undefined,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "workingnomads",
      postedAtKnown: date.known,
      category: job.category_name ?? null,
      tags: job.tags ?? null,
      location: job.location ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const workingNomadsConnector: LeadConnector = {
  source: {
    id: "workingnomads-photo-jobs",
    title: "WorkingNomads photo jobs",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method: "Публичный WorkingNomads JSON API `/api/exposed_jobs/` с жестким локальным фильтром photo retoucher/editor",
    notes:
      "EN remote job-board слой. Live-проверка 2026-06-13: API доступен, но прямых retouch/photo-editing вакансий в текущей выдаче нет; источник подключен для мониторинга будущих прямых ролей."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`WorkingNomads ${response.status}`);
    }

    const jobs = (await response.json()) as WorkingNomadsJob[];
    const leads = new Map<string, RawLead>();

    for (const job of jobs) {
      const lead = workingNomadsJobToLead(job);

      if (lead) {
        leads.set(lead.externalId, lead);
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
