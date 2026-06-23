import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type SimplyHiredJob = {
  jobKey?: string;
  title?: string;
  snippet?: string;
  company?: string;
  location?: string;
  salaryInfo?: string;
  botUrl?: string;
  dateOnIndeed?: number;
  requirements?: string[];
  jobTypes?: string[];
  remoteAttributes?: string[];
  uncategorized?: string[];
};

type SimplyHiredPageProps = {
  jobs?: SimplyHiredJob[];
};

type SimplyHiredNextData = {
  props?: {
    pageProps?: SimplyHiredPageProps;
  };
};

const queries = ["photo retoucher", "photo editor", "image editor", "photo editing", "retouching"];
const directTitlePattern =
  /\b(photo\s+retoucher|photo\s+editor|lightroom\s+editor|real\s+estate\s+photo\s+editor|wedding\s+photo\s+editor|image\s+editor)\b/i;
const bodyPhotoPattern =
  /\b(photo\s+retouch|photo\s+editing|retouching|lightroom|color\s+correction|hdr\s+blending|raw\s+wedding|product\s+images?|ecommerce\s+photo|fashion\s+retouch)\b/i;
const videoHeavyPattern =
  /\b(photo\/video|video|videographer|youtube|streaming\s+platforms?|premiere\s+pro|after\s+effects|final\s+cut\s+pro|motion\s+graphics?|stop\s+motions?|gifs?|video\s+marketing|promotional\s+video|sound\s+design)\b/i;
const broadNonPhotoPattern =
  /\b(video\s+editor|video\s+editing|short\s+form\s+video|motion\s+graphics|multimedia|social\s+media|web\s+content|news\s+editor|content\s+producer|graphic\s+designer|production\s+designer|brand\s+designer|ui\/ux|product\s+designer)\b/i;
const maxLeadAgeMs = 90 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 5 * 60 * 1000;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: number): { postedAt: string; known: boolean } {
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

function joined(value?: string[]): string | undefined {
  return value?.map(clean).filter(Boolean).join(", ") || undefined;
}

function searchUrl(query: string): string {
  const url = new URL("https://www.simplyhired.com/search");
  url.searchParams.set("q", query);
  url.searchParams.set("l", "remote");
  return url.toString();
}

function nextData(html: string): SimplyHiredNextData | undefined {
  const json = html.match(/<script id=["']__NEXT_DATA__["'] type=["']application\/json["']>([\s\S]*?)<\/script>/i)?.[1];

  if (!json) {
    return undefined;
  }

  return JSON.parse(json) as SimplyHiredNextData;
}

function isRelevant(job: SimplyHiredJob): boolean {
  const title = clean(job.title);
  const coreHaystack = [
    title,
    job.snippet,
    job.requirements?.join(" "),
    job.jobTypes?.join(" "),
    job.remoteAttributes?.join(" ")
  ]
    .filter(Boolean)
    .join(" ");
  const haystack = [coreHaystack, job.uncategorized?.join(" ")].filter(Boolean).join(" ");

  if (videoHeavyPattern.test(coreHaystack)) {
    return false;
  }

  if (broadNonPhotoPattern.test(haystack) && !directTitlePattern.test(title)) {
    return false;
  }

  return directTitlePattern.test(title) || (bodyPhotoPattern.test(haystack) && /\bphoto\b/i.test(haystack));
}

export function simplyHiredJobToLead(job: SimplyHiredJob, query = "photo retoucher"): RawLead | undefined {
  const date = parseDate(job.dateOnIndeed);
  const title = clean(job.title);
  const url = job.botUrl ? absoluteUrl(job.botUrl, "https://www.simplyhired.com") : undefined;

  if (!job.jobKey || !title || !url || !date.known || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const requirements = joined(job.requirements);
  const jobTypes = joined(job.jobTypes);
  const remote = joined(job.remoteAttributes);
  const tags = joined(job.uncategorized);
  const body = [
    clean(job.snippet),
    requirements ? `Requirements: ${requirements}` : undefined,
    tags ? `Signals: ${tags}` : undefined,
    jobTypes ? `Type: ${jobTypes}` : undefined,
    remote ? `Remote: ${remote}` : undefined,
    job.location ? `Location: ${clean(job.location)}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "simplyhired-photo-jobs",
    externalId: job.jobKey,
    title,
    body: body || title,
    url,
    author: clean(job.company) || undefined,
    budget: clean(job.salaryInfo) || undefined,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "simplyhired",
      query,
      postedAtKnown: true,
      location: job.location ?? null,
      jobType: jobTypes ?? null,
      remote: remote ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const simplyHiredConnector: LeadConnector = {
  source: {
    id: "simplyhired-photo-jobs",
    title: "SimplyHired photo jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичная SimplyHired remote search выдача из __NEXT_DATA__ по photo retoucher/editor ключам",
    notes:
      "EN job-board слой с remote-вакансиями ретушеров/фоторедакторов. Импортируем только карточки с известной датой и прямым photo editor/retoucher сигналом; видео и generic design отсекаются."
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
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`SimplyHired ${response.status}`);
      }

      for (const job of nextData(await response.text())?.props?.pageProps?.jobs ?? []) {
        const lead = simplyHiredJobToLead(job, query);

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
