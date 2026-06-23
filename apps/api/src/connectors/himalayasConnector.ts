import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type HimalayasJob = {
  title?: string;
  excerpt?: string;
  companyName?: string;
  employmentType?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  salaryPeriod?: string | null;
  seniority?: string[];
  currency?: string | null;
  locationRestrictions?: string[];
  timezoneRestrictions?: number[];
  categories?: string[];
  description?: string;
  pubDate?: number;
  expiryDate?: number;
  applicationLink?: string;
  guid?: string;
};

type HimalayasResponse = {
  jobs?: HimalayasJob[];
};

const queries = [
  "photo retoucher",
  "retoucher",
  "photo editor",
  "photo editing",
  "image editor",
  "image editing",
  "photo retouching"
];

const directPhotoPattern =
  /(photo\s+retouch|photo\s+editor|photo\s+editing|image\s+editor|image\s+editing|retoucher|retouching|lightroom|background removal|product photo|real estate photo)/i;
const directTitlePattern =
  /\b(?:photo\s+editor|photo\s+retoucher|digital\s+retoucher|image\s+editor|image\s+retoucher|retoucher|digital\s+imaging\s+artist|real\s+estate\s+photo\s+editor)\b/i;
const supportingRetouchPattern =
  /\b(?:photo\s+retouch|retouching|photo\s+editing|image\s+editing|lightroom|capture\s+one|photoshop|color\s+correction|colour\s+correction|background\s+removal|product\s+photos?|real\s+estate\s+photo|digital\s+imaging|post[-\s]?production)\b/i;
const hardNoisePattern =
  /\b(?:video|motion|animat|vfx|after\s+effects|premiere\s+pro|graphic\s+designer|visual\s+content|content\s+editor|copy\s+editor|writer|journalist|multimedia|production\s+support|social\s+media|creative\s+director|art\s+director|ux|ui|web\s+designer|talent\s+pool|volunteer|unpaid)\b/i;
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;

function searchUrl(query: string): string {
  const url = new URL("https://himalayas.app/jobs/api/search");
  url.searchParams.set("q", query);
  url.searchParams.set("page", "1");
  return url.toString();
}

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function postedAt(job: HimalayasJob): { postedAt: string; known: boolean } {
  return job.pubDate
    ? { postedAt: new Date(job.pubDate * 1000).toISOString(), known: true }
    : { postedAt: new Date().toISOString(), known: false };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function isRelevant(job: HimalayasJob): boolean {
  const title = clean(job.title);
  const text = [title, job.excerpt, job.description, job.categories?.join(" ")].filter(Boolean).join(" ");

  if (hardNoisePattern.test(text)) {
    return false;
  }

  return directTitlePattern.test(title) || (directPhotoPattern.test(text) && supportingRetouchPattern.test(text));
}

function salaryToString(job: HimalayasJob): string | undefined {
  const currency = job.currency ?? "USD";
  const period = job.salaryPeriod ? `/${job.salaryPeriod}` : "";

  if (job.minSalary && job.maxSalary) {
    return `${currency} ${job.minSalary.toLocaleString("en-US")} - ${job.maxSalary.toLocaleString("en-US")}${period}`;
  }

  if (job.minSalary) {
    return `from ${currency} ${job.minSalary.toLocaleString("en-US")}${period}`;
  }

  if (job.maxSalary) {
    return `up to ${currency} ${job.maxSalary.toLocaleString("en-US")}${period}`;
  }

  return undefined;
}

export function himalayasJobToLead(job: HimalayasJob): RawLead | undefined {
  const url = job.applicationLink ?? job.guid;
  const date = postedAt(job);

  if (!job.title || !url || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const locations = job.locationRestrictions?.join(", ");
  const categories = job.categories?.join(", ");
  const body = [
    clean(job.excerpt),
    clean(job.description),
    categories ? `Categories: ${categories}` : undefined,
    locations ? `Locations: ${locations}` : undefined
  ]
    .filter(Boolean)
    .join("\n");

  return {
    sourceId: "himalayas-photo-jobs",
    externalId: job.guid ?? url,
    title: clean(job.title),
    body: body || clean(job.title),
    url,
    author: job.companyName,
    budget: salaryToString(job),
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "himalayas",
      postedAtKnown: date.known,
      employmentType: job.employmentType ?? null,
      seniority: job.seniority?.join(", ") ?? null,
      locations: locations ?? null,
      categories: categories ?? null,
      expiresAt: job.expiryDate ? new Date(job.expiryDate * 1000).toISOString() : null
    }
  };
}

export const himalayasConnector: LeadConnector = {
  source: {
    id: "himalayas-photo-jobs",
    title: "Himalayas photo editing jobs",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method: "Официальный публичный Himalayas `/jobs/api/search` по ключам retoucher/photo editor",
    notes:
      "Собираем EN-вакансии и remote-контракты по photo editing/retouching. Himalayas просит указывать источник и вести на их URL."
  },
  async collect() {
    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      const response = await fetch(searchUrl(query), {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Himalayas ${response.status}`);
      }

      const payload = (await response.json()) as HimalayasResponse;

      for (const job of payload.jobs ?? []) {
        const lead = himalayasJobToLead(job);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
