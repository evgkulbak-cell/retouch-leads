import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type RemotiveHit = {
  id?: string;
  title?: string;
  skills?: string[];
  company_name?: string;
  locations?: string[];
  url?: string;
  salary?: string;
  category?: string;
  seniority?: string;
  job_type?: string;
  discovered_on?: string;
  remotive_com_url?: string;
  occupation?: string;
  publication_time_description?: string;
};

type RemotiveSearchPayload = {
  results?: Array<{
    hits?: RemotiveHit[];
  }>;
};

const sourceUrls = [
  "https://remotive.com/remote-jobs/o-photo-retoucher",
  "https://remotive.com/remote-jobs/o-photo-editor",
  "https://remotive.com/remote-jobs/o-image-retoucher",
  "https://remotive.com/remote-jobs/o-image-editor",
  "https://remotive.com/remote-jobs/o-retoucher"
];
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const titlePattern =
  /(photo retoucher|image retoucher|retoucher|photo editor|image editor|lightroom editor|wedding photo editor|real estate photo editor|digital imaging artist)/i;
const noisePattern = /(video|reels|photo collection|photo libraries|asteroid|data contributor)/i;

function extractInitialResults(html: string): RemotiveSearchPayload | undefined {
  const match = html.match(/window\.__INITIAL_SEARCH_RESULTS__\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);

  if (!match) {
    return undefined;
  }

  return JSON.parse(match[1]) as RemotiveSearchPayload;
}

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: string): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(`${value.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function hitToLead(hit: RemotiveHit): RawLead | undefined {
  const url = hit.remotive_com_url ?? hit.url;
  const date = parseDate(hit.discovered_on);
  const title = clean(hit.title);

  if (!hit.id || !title || !url || !isFresh(date.postedAt) || !titlePattern.test(title) || noisePattern.test(title)) {
    return undefined;
  }

  const skills = hit.skills?.join(", ");
  const locations = hit.locations?.join(", ");
  const body = [
    hit.occupation ? `Occupation: ${hit.occupation}` : undefined,
    skills ? `Skills: ${skills}` : undefined,
    locations ? `Locations: ${locations}` : undefined,
    hit.category ? `Category: ${hit.category}` : undefined
  ]
    .filter(Boolean)
    .join("\n");

  return {
    sourceId: "remotive-photo-jobs",
    externalId: hit.id,
    title,
    body: body || clean(hit.title),
    url,
    author: hit.company_name,
    budget: clean(hit.salary) || undefined,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "remotive",
      postedAtKnown: date.known,
      applyUrl: hit.url ?? null,
      category: hit.category ?? null,
      seniority: hit.seniority ?? null,
      jobType: hit.job_type ?? null,
      locations: locations ?? null,
      postedAgo: hit.publication_time_description ?? null
    }
  };
}

export const remotiveConnector: LeadConnector = {
  source: {
    id: "remotive-photo-jobs",
    title: "Remotive photo jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичные occupation-страницы Remotive с `window.__INITIAL_SEARCH_RESULTS__`",
    notes:
      "Собираем EN remote-вакансии по photo retoucher/editor. Remotive требует атрибуцию и ссылку на Remotive, поэтому ведем на remotive.com."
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
        throw new Error(`Remotive ${response.status}`);
      }

      const hits = extractInitialResults(await response.text())?.results?.flatMap((result) => result.hits ?? []) ?? [];

      for (const hit of hits) {
        const lead = hitToLead(hit);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
