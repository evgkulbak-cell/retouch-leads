import { createHash } from "node:crypto";
import { scoreLead } from "../core/scoring.js";
import { projectEnv, projectEnvList } from "../config/projectEnv.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type BraveSearchResult = {
  title?: string;
  url?: string;
  description?: string;
  age?: string;
  page_age?: string;
  published?: string;
  date?: string;
  extra_snippets?: string[];
};

type BraveSearchResponse = {
  web?: {
    results?: BraveSearchResult[];
  };
};

const defaultQueries = [
  "\"photo retoucher\" freelance job",
  "\"freelance photo retoucher\" \"needed\"",
  "\"retoucher wanted\" \"photo\"",
  "\"photo retouching\" \"looking for\"",
  "\"retoucher needed\"",
  "\"looking for a photo editor\" \"retouching\"",
  "\"photo editor\" \"remote\" \"retouching\"",
  "\"photo editing\" \"freelance\" \"retouch\"",
  "\"product photo\" \"retouching\" job",
  "\"ecommerce photo\" \"retoucher\"",
  "\"real estate photo editor\" \"remote\"",
  "\"background removal\" \"photo editing\" \"needed\"",
  "\"image editing\" \"photo retouching\""
];
const directPhotoPattern =
  /(photo\s+retouch|photo\s+editor|photo\s+editing|image\s+editor|image\s+editing|retoucher|retouching|skin\s+retouch|product\s+photo|ecommerce\s+photo|background\s+removal|color\s+correction)/i;
const maxLeadAgeMs = 30 * 24 * 60 * 60 * 1000;
const defaultMinFetchIntervalMinutes = 360;
let lastFetchAt = 0;

function envList(name: string, fallback: string[]): string[] {
  return projectEnvList(name, fallback);
}

function apiKey(): string | undefined {
  return projectEnv("BRAVE_SEARCH_API_KEY");
}

function minFetchIntervalMs(): number {
  const value = Number(projectEnv("BRAVE_SEARCH_MIN_INTERVAL_MINUTES") ?? defaultMinFetchIntervalMinutes);
  const minutes = Number.isFinite(value) ? Math.max(value, 30) : defaultMinFetchIntervalMinutes;
  return minutes * 60 * 1000;
}

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseRelativeAge(value: string, nowMs: number): string | undefined {
  const match = value.match(/(\d+)\s*(minute|minutes|hour|hours|day|days|week|weeks)\s+ago/i);

  if (!match) {
    return undefined;
  }

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multiplier = unit.startsWith("minute")
    ? 60 * 1000
    : unit.startsWith("hour")
      ? 60 * 60 * 1000
      : unit.startsWith("day")
        ? 24 * 60 * 60 * 1000
        : 7 * 24 * 60 * 60 * 1000;

  return new Date(nowMs - amount * multiplier).toISOString();
}

function parseBraveDate(result: BraveSearchResult, nowMs = Date.now()): { postedAt: string; known: boolean } {
  const candidates = [result.page_age, result.published, result.date, result.age].filter(Boolean) as string[];

  for (const candidate of candidates) {
    const relativeDate = parseRelativeAge(candidate, nowMs);

    if (relativeDate) {
      return { postedAt: relativeDate, known: true };
    }

    const parsed = Date.parse(candidate);

    if (Number.isFinite(parsed)) {
      return { postedAt: new Date(parsed).toISOString(), known: true };
    }
  }

  return { postedAt: new Date(nowMs).toISOString(), known: false };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function externalId(url: string): string {
  return createHash("sha1").update(url).digest("hex").slice(0, 16);
}

export function braveSearchResultToLead(
  result: BraveSearchResult,
  query: string,
  rank: number,
  nowMs = Date.now()
): RawLead | undefined {
  const title = clean(result.title);
  const url = result.url?.trim();
  const description = clean(result.description);
  const extraSnippets = (result.extra_snippets ?? []).map((snippet) => clean(snippet)).filter(Boolean);
  const body = [description, ...extraSnippets].filter(Boolean).join("\n");
  const date = parseBraveDate(result, nowMs);

  if (!title || !url || !body || !date.known || !isFresh(date.postedAt)) {
    return undefined;
  }

  if (!directPhotoPattern.test([title, body].join(" "))) {
    return undefined;
  }

  const lead: RawLead = {
    sourceId: "brave-search-retouch-jobs",
    externalId: externalId(url),
    title,
    body,
    url,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "brave-search",
      postedAtKnown: date.known,
      query,
      rank,
      age: result.age ?? null,
      pageAge: result.page_age ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

function searchUrl(query: string): string {
  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.searchParams.set("q", query);
  url.searchParams.set("freshness", projectEnv("BRAVE_SEARCH_FRESHNESS") ?? "pw");
  url.searchParams.set("count", projectEnv("BRAVE_SEARCH_COUNT") ?? "10");
  url.searchParams.set("extra_snippets", "true");
  url.searchParams.set("safesearch", "moderate");
  return url.toString();
}

export const braveSearchConnector: LeadConnector = {
  source: {
    id: "brave-search-retouch-jobs",
    title: "Brave Search retouch jobs",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method: "Official Brave Search API web search по свежим retouch/photo-editing ключам",
    notes:
      "Требует BRAVE_SEARCH_API_KEY. Это поисковый слой для свежих публичных страниц, не аккаунтный доступ к Upwork/Fiverr."
  },
  configuration() {
    return apiKey()
      ? {
          status: "ready",
          message: `BRAVE_SEARCH_API_KEY configured for ${envList("BRAVE_SEARCH_QUERIES", defaultQueries).length} queries, min interval ${minFetchIntervalMs() / 60_000}m`,
          requiredEnv: ["BRAVE_SEARCH_API_KEY"]
        }
      : {
          status: "waiting",
          message: "Set BRAVE_SEARCH_API_KEY to enable Brave Search API",
          requiredEnv: ["BRAVE_SEARCH_API_KEY"]
        };
  },
  async collect() {
    const key = apiKey();

    if (!key || Date.now() - lastFetchAt < minFetchIntervalMs()) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const query of envList("BRAVE_SEARCH_QUERIES", defaultQueries)) {
      const response = await fetch(searchUrl(query), {
        signal: AbortSignal.timeout(15_000),
        headers: {
          Accept: "application/json",
          "User-Agent": "retouch-leads/0.1",
          "X-Subscription-Token": key
        }
      });

      if (!response.ok) {
        throw new Error(`Brave Search ${response.status}`);
      }

      const payload = (await response.json()) as BraveSearchResponse;

      for (const [index, result] of (payload.web?.results ?? []).entries()) {
        const lead = braveSearchResultToLead(result, query, index + 1);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
