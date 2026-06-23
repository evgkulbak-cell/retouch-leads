import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";
import { parseRssItems } from "./rss.js";

const sourceUrls = [
  "https://www.virtualvocations.com/jobs/q-remote+photo+retoucher+editor+jobs/rss",
  "https://www.virtualvocations.com/jobs/q-remote+photo+editor+jobs/rss"
];
const titlePattern = /\b(photo retoucher|freelance photo retoucher|senior photo retoucher|photo editor)\b/i;

type JobPosting = {
  title?: string;
  description?: string;
  datePosted?: string;
  validThrough?: string;
  employmentType?: string | string[];
  hiringOrganization?: {
    name?: string;
  };
  applicantLocationRequirements?: {
    name?: string;
  };
};

function parseDate(value?: string): string {
  if (!value) {
    return new Date(0).toISOString();
  }

  return new Date(`${value.replace(" ", "T")}Z`).toISOString();
}

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function extractJobPosting(html: string): JobPosting | undefined {
  const matches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];

  for (const match of matches) {
    try {
      const parsed = JSON.parse(match[1]) as JobPosting;

      if (parsed.title || parsed.datePosted) {
        return parsed;
      }
    } catch {
      // Ignore non-JobPosting JSON-LD blocks.
    }
  }

  return undefined;
}

async function fetchJobPosting(url: string): Promise<JobPosting | undefined> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      "User-Agent": "retouch-leads/0.1"
    }
  });

  if (!response.ok) {
    return undefined;
  }

  return extractJobPosting(await response.text());
}

export const virtualVocationsConnector: LeadConnector = {
  source: {
    id: "virtualvocations-photo-jobs",
    title: "Virtual Vocations photo jobs RSS",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичные RSS-ленты Virtual Vocations по remote photo retoucher/editor",
    notes:
      "Собираем RSS-карточки без даты публикации; в боте такие лиды помечаются как `дата не указана`. Часть откликов может требовать аккаунт Virtual Vocations."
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
        throw new Error(`Virtual Vocations ${response.status}`);
      }

      for (const item of parseRssItems(await response.text())) {
        if (!titlePattern.test(item.title) || !item.link) {
          continue;
        }

        const jobPosting = await fetchJobPosting(item.link);
        const employmentType = Array.isArray(jobPosting?.employmentType)
          ? jobPosting.employmentType.join(", ")
          : jobPosting?.employmentType;

        leads.set(item.guid ?? item.link, {
          sourceId: "virtualvocations-photo-jobs",
          externalId: item.guid ?? item.link,
          title: jobPosting?.title ?? item.title,
          body: clean(jobPosting?.description ?? item.description ?? item.title),
          url: item.link,
          author: jobPosting?.hiringOrganization?.name,
          postedAt: parseDate(jobPosting?.datePosted ?? item.pubDate),
          languageHint: "en",
          metadata: {
            source: "virtual_vocations",
            postedAtKnown: Boolean(jobPosting?.datePosted ?? item.pubDate),
            employmentType: employmentType ?? null,
            locations: jobPosting?.applicantLocationRequirements?.name ?? null,
            expiresAt: jobPosting?.validThrough ? parseDate(jobPosting.validThrough) : null
          }
        });
      }
    }

    return [...leads.values()];
  }
};
