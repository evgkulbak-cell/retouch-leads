import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, decodeHtml, htmlToText, idFromUrl } from "./html.js";
import type { LeadConnector } from "./types.js";

type HubstaffTalentJob = {
  id: string;
  title: string;
  url: string;
  company?: string;
  location?: string;
  budget?: string;
  jobType?: string;
  body?: string;
  tags: string[];
  postedAt: string;
  postedAtKnown: boolean;
  postedAtLabel?: string;
  postedAtExact?: string;
};

const baseUrl = "https://hubstafftalent.net";
const queries = ["photo retouching", "photo editor", "retoucher", "image editing"];
const directTitlePattern =
  /\b(?:photo\s+retoucher|photo\s+editor|image\s+retoucher|image\s+editor|real\s+estate\s+photo\s+editor|wedding\s+photo\s+editor|lightroom\s+editor|retoucher)\b/i;
const bodyPhotoPattern =
  /\b(?:photo\s+retouch|photo\s+editing|photo\s+editor|retouching|real\s+estate\s+photos?|image\s+processing|image\s+editing|lightroom|photoshop|color\s+correction|exposure\s+adjustments?|perspective\s+corrections?|window\s+pulls?|sky\s+replacements?|background\s+removal|product\s+photos?|ecommerce\s+photos?|wedding\s+photos?)\b/i;
const titleNoisePattern =
  /\b(?:photo\s*(?:&|and|\/)\s*video|video\s*(?:&|and|\/)\s*photo|video\s+editor|motion\s+graphics?|content\s+creator|social\s+media|graphic\s+designer|marketing|autocad|cad|3d|ai\s+artist|prompt\s+engineer|illustrator)\b/i;
const bodyNoisePattern =
  /\b(?:youtube|tiktok|reels|short-form\s+video|video\s+production|video\s+editing|premiere\s+pro|after\s+effects|final\s+cut|motion\s+graphics|social\s+media\s+content|brand\s+identity|logo\s+design|web\s+design|ui\/ux|autocad|cad\s+drawings?|3d\s+model)\b/i;
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 30 * 60 * 1000;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

function clean(value?: string): string {
  return htmlToText(value ?? "")
    .replace(/\\([$])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanAttr(value?: string): string {
  return decodeHtml(value ?? "")
    .replace(/\\([$])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function firstMatch(block: string | undefined, pattern: RegExp): string | undefined {
  return block?.match(pattern)?.[1];
}

function normalizeJsString(value: string): string {
  try {
    return JSON.parse(`"${value.replace(/\u2028|\u2029/g, " ")}"`) as string;
  } catch {
    return value
      .replace(/\\\//g, "/")
      .replace(/\\"/g, '"')
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "\r")
      .replace(/\\t/g, "\t");
  }
}

export function extractHubstaffTalentResultsHtml(payload: string): string {
  if (/<div\b[^>]*class="[^"]*\bsearch-result\b/i.test(payload)) {
    return payload;
  }

  const match = payload.match(/\$\(['"]#results['"]\)\.html\("((?:\\.|[^"\\])*)"\);/);
  return match ? normalizeJsString(match[1]) : "";
}

function cardBlocks(html: string): string[] {
  return [...html.matchAll(/<div\b[^>]*class="[^"]*\bsearch-result\b[\s\S]*?(?=<div\b[^>]*class="[^"]*\bsearch-result\b|$)/gi)].map(
    (match) => match[0]
  );
}

function anchorWithClass(block: string, className: string): string | undefined {
  return block.match(new RegExp(`<a\\b[^>]*class="[^"]*\\b${className}\\b[^"]*"[^>]*>[\\s\\S]*?<\\/a>`, "i"))?.[0];
}

function parseTags(block: string): string[] {
  return [...block.matchAll(/<a\b[^>]*class="[^"]*\btag\b[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((match) => clean(match[1]))
    .filter((tag) => tag && !/^\+\d+/.test(tag));
}

function parseHubstaffDateLabel(value: string | undefined, nowMs: number): { postedAt: string; known: boolean } {
  const normalized = clean(value).toLowerCase();

  if (!normalized) {
    return { postedAt: new Date(nowMs).toISOString(), known: false };
  }

  if (/\b(?:just now|today)\b/.test(normalized)) {
    return { postedAt: new Date(nowMs).toISOString(), known: true };
  }

  if (/\byesterday\b/.test(normalized)) {
    return { postedAt: new Date(nowMs - 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  const amount = Number(normalized.match(/\b(\d+)\b/)?.[1] ?? 1);

  if (Number.isFinite(amount)) {
    if (/\b(?:mins?|minutes?)\s+ago\b/.test(normalized)) {
      return { postedAt: new Date(nowMs - amount * 60 * 1000).toISOString(), known: true };
    }

    if (/\b(?:hrs?|hours?)\s+ago\b/.test(normalized)) {
      return { postedAt: new Date(nowMs - amount * 60 * 60 * 1000).toISOString(), known: true };
    }

    if (/\bdays?\s+ago\b/.test(normalized)) {
      return { postedAt: new Date(nowMs - amount * 24 * 60 * 60 * 1000).toISOString(), known: true };
    }

    if (/\bweeks?\s+ago\b/.test(normalized)) {
      return { postedAt: new Date(nowMs - amount * 7 * 24 * 60 * 60 * 1000).toISOString(), known: true };
    }

    if (/\bmonths?\s+ago\b/.test(normalized)) {
      return { postedAt: new Date(nowMs - amount * 30 * 24 * 60 * 60 * 1000).toISOString(), known: true };
    }
  }

  const monthMatch = normalized.match(
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)\.?\s+(\d{1,2})\b/i
  );

  if (monthMatch) {
    const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(
      monthMatch[1].slice(0, 3)
    );
    const day = Number(monthMatch[2]);
    let date = Date.UTC(new Date(nowMs).getUTCFullYear(), month, day, 12, 0, 0);

    if (date - nowMs > 24 * 60 * 60 * 1000) {
      date = Date.UTC(new Date(nowMs).getUTCFullYear() - 1, month, day, 12, 0, 0);
    }

    return Number.isNaN(date)
      ? { postedAt: new Date(nowMs).toISOString(), known: false }
      : { postedAt: new Date(date).toISOString(), known: true };
  }

  return { postedAt: new Date(nowMs).toISOString(), known: false };
}

export function hubstaffTalentDateToIso(
  label: string | undefined,
  exact: string | undefined,
  nowMs = Date.now()
): { postedAt: string; known: boolean } {
  const normalizedExact = cleanAttr(exact).replace(/\bat\s+/i, " ").replace(/\s+/g, " ").trim();

  if (normalizedExact) {
    const parsed = Date.parse(`${normalizedExact} UTC`);

    if (!Number.isNaN(parsed)) {
      return { postedAt: new Date(parsed).toISOString(), known: true };
    }
  }

  return parseHubstaffDateLabel(label, nowMs);
}

export function parseHubstaffTalentJobs(payload: string, nowMs = Date.now()): HubstaffTalentJob[] {
  const jobs: HubstaffTalentJob[] = [];

  for (const block of cardBlocks(extractHubstaffTalentResultsHtml(payload))) {
    const titleAnchor = anchorWithClass(block, "name");
    const href = firstMatch(titleAnchor, /\bhref="([^"]+)"/i);
    const title = clean(titleAnchor);

    if (!href || !title) {
      continue;
    }

    const url = absoluteUrl(cleanAttr(href), baseUrl);
    const companyAnchor = anchorWithClass(block, "job-agency");
    const budget = clean(firstMatch(block, /<div\b[^>]*class="[^"]*(?:pay-rate|fixed-price)[^"]*"[^>]*>([\s\S]*?)<\/div>/i));
    const jobType = clean(firstMatch(block, /<span\b[^>]*class="[^"]*\blabel\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i));
    const location = clean(firstMatch(block, /<strong>\s*HQ:\s*<\/strong>\s*([\s\S]*?)(?:<br\b|<\/div>|<\/span>)/i));
    const body = clean(
      firstMatch(block, /<div\b[^>]*class="[^"]*(?:profil-bio|profile-bio)[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
    );
    const tags = parseTags(block);
    const postedAtExact = cleanAttr(firstMatch(block, /\bdata-original-title="([^"]+)"/i));
    const postedAtLabel = clean(firstMatch(block, /title="Created"[^>]*><\/i>\s*([\s\S]*?)<\/span>/i));
    const date = hubstaffTalentDateToIso(postedAtLabel, postedAtExact, nowMs);

    jobs.push({
      id: idFromUrl(url),
      title,
      url,
      company: clean(companyAnchor),
      location,
      budget,
      jobType,
      body,
      tags,
      postedAt: date.postedAt,
      postedAtKnown: date.known,
      postedAtLabel,
      postedAtExact
    });
  }

  return jobs;
}

function isFresh(postedAt: string): boolean {
  const parsed = Date.parse(postedAt);
  return !Number.isNaN(parsed) && Date.now() - parsed <= maxLeadAgeMs && parsed - Date.now() <= 24 * 60 * 60 * 1000;
}

function isRelevant(job: HubstaffTalentJob): boolean {
  const title = clean(job.title);
  const details = [job.body, job.tags.join(" "), job.jobType, job.location].filter(Boolean).join(" ");
  const haystack = `${title} ${details}`;

  if (!directTitlePattern.test(title) || titleNoisePattern.test(title)) {
    return false;
  }

  if (!bodyPhotoPattern.test(haystack)) {
    return false;
  }

  return !bodyNoisePattern.test(details) || bodyPhotoPattern.test(details);
}

export function hubstaffTalentJobToLead(job: HubstaffTalentJob, query = "photo retouching"): RawLead | undefined {
  if (!job.id || !job.title || !job.url || !job.postedAtKnown || !isFresh(job.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const tags = job.tags.join(", ");
  const body = [
    job.body,
    tags ? `Skills: ${tags}` : undefined,
    job.jobType ? `Type: ${job.jobType}` : undefined,
    job.location ? `Location: ${job.location}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "hubstafftalent-photo-jobs",
    externalId: job.id,
    title: job.title,
    body: body || job.title,
    url: job.url,
    author: job.company,
    budget: job.budget,
    postedAt: job.postedAt,
    languageHint: "en",
    metadata: {
      source: "hubstaff_talent",
      query,
      postedAtKnown: true,
      relativeDate: job.postedAtLabel ?? null,
      location: job.location ?? null,
      jobType: job.jobType ?? null,
      tags: tags || null,
      remote: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

function searchUrls(query: string): string[] {
  const url = new URL("/search/jobs", baseUrl);
  url.searchParams.set("search[keywords]", query);
  url.searchParams.set("page", "1");
  const latestUrl = new URL(url.toString());
  latestUrl.searchParams.set("search[sort_by]", "date_added");
  return [latestUrl.toString(), url.toString()];
}

export const hubstaffTalentConnector: LeadConnector = {
  source: {
    id: "hubstafftalent-photo-jobs",
    title: "Hubstaff Talent photo jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичная XHR-выдача Hubstaff Talent jobs по photo retouching/photo editor ключам",
    notes:
      "EN remote marketplace/job-board слой без логина. Импортируем только прямые Photo Editor/Retoucher роли; photo&video, motion, social и generic design шум отсекаются."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      for (const url of searchUrls(query)) {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(20_000),
          headers: {
            "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
            Accept: "text/javascript, application/javascript, */*; q=0.01",
            "X-Requested-With": "XMLHttpRequest"
          }
        });

        if (response.status === 429) {
          lastFetchAt = Date.now();
          return cachedLeads;
        }

        if (!response.ok) {
          throw new Error(`Hubstaff Talent ${response.status}`);
        }

        for (const job of parseHubstaffTalentJobs(await response.text())) {
          const lead = hubstaffTalentJobToLead(job, query);

          if (lead) {
            leads.set(lead.externalId, lead);
          }
        }
      }
    }

    cachedLeads = [...leads.values()];
    lastFetchAt = Date.now();
    return cachedLeads;
  }
};
