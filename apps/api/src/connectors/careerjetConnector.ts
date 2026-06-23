import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { RawLead } from "../types.js";
import { absoluteUrl, decodeHtml, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type CareerjetJob = {
  id: string;
  title: string;
  company?: string;
  location?: string;
  budget?: string;
  description?: string;
  url: string;
  relativeDate?: string;
};

const baseUrl = "https://www.careerjet.com";
const sourceUrls = [
  "https://www.careerjet.com/photo-retoucher-jobs?sort=date",
  "https://www.careerjet.com/digital-retoucher-jobs?sort=date"
];
const titlePattern = /\b(?:photo\s+retoucher|digital\s+retoucher|retoucher|photography\s+retoucher|color\s+retoucher)\b/i;
const noisePattern =
  /\b(?:photo\s+booth|photo\s+technician|photo\s+retail|photographer|product\s+photographer|photo\s+&\s+video|photo\s+and\s+video|video\s+editor|publicist|asset\s+manager)\b/i;
const execFileAsync = promisify(execFile);

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function attr(value: string): string {
  return decodeHtml(value).replace(/\s+/g, " ").trim();
}

function firstMatch(block: string, pattern: RegExp): string | undefined {
  return block.match(pattern)?.[1];
}

export function careerjetRelativeDateToIso(value: string | undefined, nowMs = Date.now()): {
  postedAt: string;
  known: boolean;
} {
  const normalized = clean(value).toLowerCase();
  let days: number | undefined;

  if (!normalized) {
    days = undefined;
  } else if (/\b(?:today|just posted|just now)\b/.test(normalized)) {
    days = 0;
  } else if (/\byesterday\b/.test(normalized)) {
    days = 1;
  } else {
    const amount = Number(normalized.match(/\b(\d+)\b/)?.[1] ?? 1);

    if (/\bhours?\s+ago\b/.test(normalized)) {
      days = 0;
    } else if (/\bdays?\s+ago\b/.test(normalized)) {
      days = amount;
    } else if (/\bweeks?\s+ago\b/.test(normalized)) {
      days = amount * 7;
    } else if (/\bmonths?\s+ago\b/.test(normalized)) {
      days = amount * 30;
    }
  }

  if (days === undefined || !Number.isFinite(days)) {
    return { postedAt: new Date(nowMs).toISOString(), known: false };
  }

  return { postedAt: new Date(nowMs - days * 24 * 60 * 60 * 1000).toISOString(), known: true };
}

export function parseCareerjetJobs(html: string): CareerjetJob[] {
  const jobs: CareerjetJob[] = [];

  for (const block of html
    .split(/<article\b/g)
    .slice(1)
    .map((chunk) => `<article${chunk}`)) {
    if (!/\bclass="job\b/.test(block)) {
      continue;
    }

    const dataUrl = firstMatch(block, /\bdata-url="([^"]+)"/);
    const link = block.match(/<a\s+[^>]*href="([^"]+)"\s+title="([^"]+)"/);
    const url = link?.[1] ?? dataUrl;
    const title = link?.[2];

    if (!url || !title) {
      continue;
    }

    const company = firstMatch(block, /<p class="company">([\s\S]*?)<\/p>/);
    const location = firstMatch(block, /<ul class="location">([\s\S]*?)<\/ul>/);
    const salary = firstMatch(block, /<ul class="salary">([\s\S]*?)<\/ul>/);
    const description = firstMatch(block, /<div class="desc">([\s\S]*?)<\/div>/);
    const relativeDate = firstMatch(
      block,
      /<span class="badge badge-r badge-s badge-icon">[\s\S]*?<\/svg>\s*([\s\S]*?)<\/span>/
    );
    const externalId = (dataUrl ?? url).replace(/^\//, "");

    jobs.push({
      id: externalId,
      title: attr(title),
      company: clean(company),
      location: clean(location),
      budget: clean(salary),
      description: clean(description),
      url: absoluteUrl(url, baseUrl),
      relativeDate: clean(relativeDate)
    });
  }

  return jobs;
}

export function careerjetJobToLead(job: CareerjetJob, nowMs = Date.now()): RawLead | undefined {
  if (!titlePattern.test(job.title) || noisePattern.test(job.title)) {
    return undefined;
  }

  const date = careerjetRelativeDateToIso(job.relativeDate, nowMs);
  const details = [
    job.company ? `Company: ${job.company}` : undefined,
    job.location ? `Location: ${job.location}` : undefined,
    job.description
  ]
    .filter(Boolean)
    .join("\n");

  return {
    sourceId: "careerjet-photo-retoucher-jobs",
    externalId: job.id,
    title: job.title,
    body: details || job.title,
    url: job.url,
    author: job.company,
    budget: job.budget,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "careerjet",
      location: job.location ?? null,
      postedAtKnown: date.known,
      relativeDate: job.relativeDate ?? null
    }
  };
}

function hasCareerjetJobs(html: string): boolean {
  return /<article\b[\s\S]+?\bclass="job\b/.test(html);
}

async function fetchCareerjetHtml(url: string): Promise<string> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      "User-Agent": "Mozilla/5.0",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });

  if (!response.ok) {
    throw new Error(`Careerjet ${response.status}`);
  }

  const html = await response.text();

  if (hasCareerjetJobs(html)) {
    return html;
  }

  const { stdout } = await execFileAsync(
    "curl",
    ["-sL", "--max-time", "20", "-A", "Mozilla/5.0", url],
    {
      maxBuffer: 2 * 1024 * 1024
    }
  );

  if (!hasCareerjetJobs(stdout)) {
    return html;
  }

  return stdout;
}

export const careerjetConnector: LeadConnector = {
  source: {
    id: "careerjet-photo-retoucher-jobs",
    title: "Careerjet photo retoucher jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичная HTML-выдача Careerjet по photo/digital retoucher",
    notes:
      "EN job-board слой: импортируем только прямые retoucher-роли из Careerjet. Даты относительные, поэтому свежесть считается по `today/yesterday/N days ago`."
  },
  async collect() {
    const leads = new Map<string, RawLead>();

    for (const url of sourceUrls) {
      for (const job of parseCareerjetJobs(await fetchCareerjetHtml(url))) {
        const lead = careerjetJobToLead(job);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
