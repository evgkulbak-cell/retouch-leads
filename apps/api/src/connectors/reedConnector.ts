import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { decodeHtml, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type ReedJob = {
  jobDetail?: {
    jobId?: number;
    jobTitle?: string;
    jobDescription?: string;
    dateCreated?: string;
    displayDate?: string;
    dateUpdated?: string;
    displayLocationName?: string;
    countyLocation?: string;
    externalUrl?: string;
    ouName?: string;
    salaryCurrencyId?: number;
    salaryFrom?: number;
    salaryTo?: number;
    salaryType?: number;
    taxonomyLevel1?: string;
    taxonomyLevel2?: string | null;
    remoteWorkingOption?: string;
    isFullTime?: boolean;
    isPartTime?: boolean;
    isEasyApply?: boolean;
    eligibleUkOnly?: boolean;
  };
  profileName?: string;
  url?: string;
};

type ReedNextData = {
  props?: {
    pageProps?: {
      searchResults?: {
        jobs?: ReedJob[];
        promotedJobs?: ReedJob[];
      };
    };
  };
};

const sourceUrls = [
  "https://www.reed.co.uk/jobs/photo-retoucher-jobs",
  "https://www.reed.co.uk/jobs/photoshop-retoucher-jobs",
  "https://www.reed.co.uk/jobs/image-retoucher-jobs",
  "https://www.reed.co.uk/jobs/photo-editor-jobs"
];
const maxLeadAgeMs = 45 * 24 * 60 * 60 * 1000;
const directRetouchTitlePattern =
  /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|retoucher|photo\s+editor|image\s+editor|post[-\s]?production\s+(?:retoucher|editor))\b/i;
const supportingRetouchPattern =
  /\b(?:retouch(?:ing)?|photo\s+editing|image\s+editing|photoshop|lightroom|capture\s+one|colour\s+correction|color\s+correction|product\s+photos?|ecommerce\s+images?|background\s+(?:cleanup|removal|clean-up)|post[-\s]?production)\b/i;
const hardNoiseTitlePattern =
  /\b(?:photographer|videographer|video|motion|optical|contact\s+lens|assistant|teacher|lecturer|graphic\s+designer|brand\s+designer|artworker|pre-press|reprographics|social\s+media|content\s+creator|newsletter|copy\s+editor)\b/i;

function clean(value?: string): string {
  return htmlToText(decodeHtml(value ?? "")).replace(/\s+/g, " ").trim();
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

function salaryToString(job: ReedJob): string | undefined {
  const detail = job.jobDetail;
  const from = detail?.salaryFrom;
  const to = detail?.salaryTo;

  if (!from && !to) {
    return undefined;
  }

  const currency = detail?.salaryCurrencyId === 1 ? "GBP" : "GBP";
  return from && to && from !== to
    ? `${currency} ${from.toLocaleString("en-GB")} - ${to.toLocaleString("en-GB")}`
    : `${currency} ${(from ?? to)?.toLocaleString("en-GB")}`;
}

function reedUrl(job: ReedJob): string | undefined {
  if (job.url) {
    return new URL(job.url, "https://www.reed.co.uk").toString();
  }

  const id = job.jobDetail?.jobId;
  return id ? `https://www.reed.co.uk/jobs/${id}` : undefined;
}

function isRemoteOrHybrid(job: ReedJob): boolean {
  const option = clean(job.jobDetail?.remoteWorkingOption).toLowerCase();
  const text = `${job.jobDetail?.jobTitle ?? ""}\n${job.jobDetail?.jobDescription ?? ""}`.toLowerCase();

  return option.includes("remote") || option.includes("hybrid") || /\b(?:remote|work\s+from\s+home|wfh|home[-\s]?based)\b/.test(text);
}

function isRelevant(job: ReedJob): boolean {
  const title = clean(job.jobDetail?.jobTitle);
  const body = clean(job.jobDetail?.jobDescription);
  const text = `${title}\n${body}`;

  if (!title || hardNoiseTitlePattern.test(title) || !isRemoteOrHybrid(job)) {
    return false;
  }

  return directRetouchTitlePattern.test(title) && supportingRetouchPattern.test(text);
}

export function parseReedJobs(html: string): ReedJob[] {
  const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);

  if (!match) {
    return [];
  }

  const data = JSON.parse(match[1]) as ReedNextData;
  const results = data.props?.pageProps?.searchResults;
  return [...(results?.jobs ?? []), ...(results?.promotedJobs ?? [])];
}

export function reedJobToLead(job: ReedJob): RawLead | undefined {
  const detail = job.jobDetail;
  const date = parseDate(detail?.displayDate ?? detail?.dateCreated ?? detail?.dateUpdated);
  const url = reedUrl(job);
  const title = clean(detail?.jobTitle);

  if (!detail?.jobId || !url || !title || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const location = [clean(detail.displayLocationName), clean(detail.countyLocation)].filter(Boolean).join(", ");
  const body = [
    clean(detail.jobDescription),
    detail.remoteWorkingOption ? `Working option: ${clean(detail.remoteWorkingOption)}` : undefined,
    location ? `Location: ${location}` : undefined,
    detail.taxonomyLevel1 || detail.taxonomyLevel2
      ? `Category: ${[detail.taxonomyLevel1, detail.taxonomyLevel2].filter(Boolean).join(" / ")}`
      : undefined,
    detail.eligibleUkOnly ? "Eligible UK only: yes" : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "reed-photo-retouch-jobs",
    externalId: String(detail.jobId),
    title,
    body: body || title,
    url,
    author: clean(job.profileName ?? detail.ouName) || undefined,
    budget: salaryToString(job),
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "reed",
      postedAtKnown: date.known,
      location: location || null,
      remoteWorkingOption: detail.remoteWorkingOption ?? null,
      externalUrl: detail.externalUrl ?? null,
      eligibleUkOnly: detail.eligibleUkOnly ?? null,
      isEasyApply: detail.isEasyApply ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const reedConnector: LeadConnector = {
  source: {
    id: "reed-photo-retouch-jobs",
    title: "Reed photo retouch jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичная Reed.co.uk jobs-страница с Next.js JSON и строгим remote/hybrid photo-retouch фильтром",
    notes:
      "UK job-board слой без ключа. Поиск Reed шумит optical/photographer/video/artworker ролями, поэтому импортируются только direct retoucher/photo editor роли с remote/hybrid сигналом."
  },
  async collect() {
    const leads = new Map<string, RawLead>();

    for (const url of sourceUrls) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Reed ${response.status}`);
      }

      for (const job of parseReedJobs(await response.text())) {
        const lead = reedJobToLead(job);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
