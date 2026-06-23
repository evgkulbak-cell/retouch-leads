import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type RemoteOkJob = {
  id?: string;
  position?: string;
  company?: string;
  date?: string;
  url?: string;
  location?: string;
  tags?: string[];
  description?: string;
  salary_min?: number;
  salary_max?: number;
};

const sourceUrl = "https://remoteok.com/remote-photoshop-jobs.json";
const titlePattern = /(retouch|photo retoucher|photo editor|image editor|lightroom editor|wedding photo editor)/i;
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function isFresh(value?: string): boolean {
  if (!value) {
    return true;
  }

  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function isRelevant(job: RemoteOkJob): boolean {
  return titlePattern.test(job.position ?? "");
}

function salaryToString(job: RemoteOkJob): string | undefined {
  if (job.salary_min && job.salary_max) {
    return `$${job.salary_min.toLocaleString("en-US")} - $${job.salary_max.toLocaleString("en-US")}`;
  }

  if (job.salary_min) {
    return `from $${job.salary_min.toLocaleString("en-US")}`;
  }

  if (job.salary_max) {
    return `up to $${job.salary_max.toLocaleString("en-US")}`;
  }

  return undefined;
}

function jobToLead(job: RemoteOkJob): RawLead | undefined {
  if (!job.id || !job.position || !job.url || !isFresh(job.date) || !isRelevant(job)) {
    return undefined;
  }

  const date = job.date
    ? { postedAt: new Date(job.date).toISOString(), known: true }
    : { postedAt: new Date().toISOString(), known: false };
  const tags = job.tags?.join(", ");
  const body = [clean(job.description), tags ? `Tags: ${tags}` : undefined, job.location ? `Location: ${job.location}` : undefined]
    .filter(Boolean)
    .join("\n");

  return {
    sourceId: "remoteok-photoshop-jobs",
    externalId: job.id,
    title: clean(job.position),
    body: body || clean(job.position),
    url: job.url,
    author: job.company,
    budget: salaryToString(job),
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "remoteok",
      postedAtKnown: date.known,
      location: job.location ?? null,
      tags: tags ?? null
    }
  };
}

export const remoteOkConnector: LeadConnector = {
  source: {
    id: "remoteok-photoshop-jobs",
    title: "RemoteOK Photoshop/photo jobs",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method: "Публичный JSON feed RemoteOK `remote-photoshop-jobs.json` с локальным фильтром по photo/retouch",
    notes:
      "Источник может давать 0 лидов, если в текущем JSON нет прямых photo/retouch вакансий. RemoteOK требует атрибуцию и ссылку на RemoteOK."
  },
  async collect() {
    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`RemoteOK ${response.status}`);
    }

    const payload = (await response.json()) as RemoteOkJob[];
    const leads = new Map<string, RawLead>();

    for (const job of payload.slice(1)) {
      const lead = jobToLead(job);

      if (lead) {
        leads.set(lead.externalId, lead);
      }
    }

    return [...leads.values()];
  }
};
