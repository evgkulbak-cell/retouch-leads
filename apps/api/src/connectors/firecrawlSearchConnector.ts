import { createHash } from "node:crypto";
import { scoreLead } from "../core/scoring.js";
import { projectEnv, projectEnvList } from "../config/projectEnv.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type FirecrawlMetadata = Record<string, unknown>;

type FirecrawlSearchResult = {
  title?: string;
  description?: string;
  snippet?: string;
  url?: string;
  date?: string;
  markdown?: string;
  metadata?: FirecrawlMetadata;
};

type FirecrawlSearchResponse = {
  success?: boolean;
  data?: {
    web?: FirecrawlSearchResult[];
    news?: FirecrawlSearchResult[];
  };
  warning?: string;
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
  return projectEnv("FIRECRAWL_API_KEY");
}

function minFetchIntervalMs(): number {
  const value = Number(projectEnv("FIRECRAWL_SEARCH_MIN_INTERVAL_MINUTES") ?? defaultMinFetchIntervalMinutes);
  const minutes = Number.isFinite(value) ? Math.max(value, 30) : defaultMinFetchIntervalMinutes;
  return minutes * 60 * 1000;
}

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function metadataString(metadata: FirecrawlMetadata | undefined, key: string): string | undefined {
  const value = metadata?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function parseFirecrawlDate(result: FirecrawlSearchResult): { postedAt: string; known: boolean } {
  const metadata = result.metadata;
  const candidates = [
    result.date,
    metadataString(metadata, "publishedTime"),
    metadataString(metadata, "article:published_time"),
    metadataString(metadata, "og:published_time"),
    metadataString(metadata, "datePublished"),
    metadataString(metadata, "publishDate"),
    metadataString(metadata, "modifiedTime"),
    metadataString(metadata, "dateModified")
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    const parsed = Date.parse(candidate);

    if (Number.isFinite(parsed)) {
      return { postedAt: new Date(parsed).toISOString(), known: true };
    }
  }

  return { postedAt: new Date().toISOString(), known: false };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function externalId(url: string): string {
  return createHash("sha1").update(url).digest("hex").slice(0, 16);
}

export function firecrawlSearchResultToLead(
  result: FirecrawlSearchResult,
  query: string,
  rank: number,
  resultType: "web" | "news"
): RawLead | undefined {
  const title = clean(result.title ?? metadataString(result.metadata, "title"));
  const url = result.url ?? metadataString(result.metadata, "sourceURL") ?? metadataString(result.metadata, "url");
  const description = clean(result.description ?? result.snippet ?? metadataString(result.metadata, "description"));
  const markdown = clean(result.markdown).slice(0, 1200);
  const body = [description, markdown].filter(Boolean).join("\n");
  const date = parseFirecrawlDate(result);

  if (!title || !url || !body || !date.known || !isFresh(date.postedAt)) {
    return undefined;
  }

  if (!directPhotoPattern.test([title, body].join(" "))) {
    return undefined;
  }

  const lead: RawLead = {
    sourceId: "firecrawl-search-retouch-jobs",
    externalId: externalId(url),
    title,
    body,
    url,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "firecrawl-search",
      postedAtKnown: date.known,
      query,
      rank,
      resultType
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

function requestBody(query: string) {
  const limit = Number(projectEnv("FIRECRAWL_SEARCH_LIMIT") ?? 10);
  const body: Record<string, unknown> = {
    query,
    limit: Number.isFinite(limit) ? Math.max(Math.min(limit, 20), 1) : 10,
    sources: ["web", "news"],
    tbs: projectEnv("FIRECRAWL_SEARCH_TBS") ?? "sbd:1,qdr:w",
    country: projectEnv("FIRECRAWL_SEARCH_COUNTRY") ?? "US",
    ignoreInvalidURLs: true,
    timeout: 30_000
  };

  if (projectEnv("FIRECRAWL_SEARCH_SCRAPE") === "true") {
    body.scrapeOptions = {
      formats: [{ type: "markdown" }]
    };
  }

  return body;
}

export const firecrawlSearchConnector: LeadConnector = {
  source: {
    id: "firecrawl-search-retouch-jobs",
    title: "Firecrawl Search retouch jobs",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method: "Official Firecrawl Search API по свежим retouch/photo-editing ключам",
    notes:
      "Требует FIRECRAWL_API_KEY. Берем только результаты с известной датой публикации; web-результаты без даты не идут в автопост."
  },
  configuration() {
    return apiKey()
      ? {
          status: "ready",
          message: `FIRECRAWL_API_KEY configured for ${envList("FIRECRAWL_SEARCH_QUERIES", defaultQueries).length} queries, min interval ${minFetchIntervalMs() / 60_000}m`,
          requiredEnv: ["FIRECRAWL_API_KEY"]
        }
      : {
          status: "waiting",
          message: "Set FIRECRAWL_API_KEY to enable Firecrawl Search API",
          requiredEnv: ["FIRECRAWL_API_KEY"]
        };
  },
  async collect() {
    const key = apiKey();

    if (!key || Date.now() - lastFetchAt < minFetchIntervalMs()) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const query of envList("FIRECRAWL_SEARCH_QUERIES", defaultQueries)) {
      const response = await fetch("https://api.firecrawl.dev/v2/search", {
        method: "POST",
        signal: AbortSignal.timeout(45_000),
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "User-Agent": "retouch-leads/0.1"
        },
        body: JSON.stringify(requestBody(query))
      });

      if (!response.ok) {
        throw new Error(`Firecrawl Search ${response.status}`);
      }

      const payload = (await response.json()) as FirecrawlSearchResponse;

      if (payload.success === false) {
        throw new Error(payload.warning ? `Firecrawl Search failed: ${payload.warning}` : "Firecrawl Search failed");
      }

      for (const resultType of ["web", "news"] as const) {
        for (const [index, result] of (payload.data?.[resultType] ?? []).entries()) {
          const lead = firecrawlSearchResultToLead(result, query, index + 1, resultType);

          if (lead) {
            leads.set(lead.externalId, lead);
          }
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
