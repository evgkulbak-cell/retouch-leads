import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, decodeHtml, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

const sourceId = "fashionworkie-retouch-jobs";
const baseUrl = "https://www.fashionworkie.com";
const searchQueries = ["retoucher", "retouch"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 5 * 60 * 1000;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

const titleRetouchPattern =
  /\b(?:(?:junior|senior|lead|freelance|mid(?:-|\s*)weight)\s+)?(?:(?:photo|image|digital|e-?commerce|product)\s+)?retoucher\b/i;
const bodyRetouchPattern =
  /\b(?:retouch(?:er|ing)?|retouch product images|photo\s+retouching|e-?commerce\s+imagery|product\s+images?|image\s+enhancements?|background\s+clean-?up|colour\s+correction|color\s+correction|photoshop|lightroom|capture\s+one)\b/i;
const titleNoisePattern =
  /\b(?:photographer|graphic\s+designer|digital\s+designer|communications?\s+executive|social\s+video|video\s+editor|publicist|sales\s+consultant|ecommerce\s+assistant)\b/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function metaContent(html: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+(?:name|property)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${escaped}["'][^>]*>`, "i")
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);

    if (match?.[1]) {
      return clean(decodeHtml(match[1]));
    }
  }

  return undefined;
}

function canonicalUrl(html: string, fallbackUrl: string): string {
  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["'][^>]*>/i)?.[1];
  return canonical ? absoluteUrl(decodeHtml(canonical), baseUrl) : fallbackUrl;
}

function listingId(html: string, url: string): string {
  return (
    html.match(/Listing ID:\s*<\/?[^>]*>\s*(\d+)/i)?.[1] ??
    html.match(/<link[^>]+rel=["']shortlink["'][^>]+href=["'][^"']*\/node\/(\d+)["'][^>]*>/i)?.[1] ??
    url.replace(/\/$/, "").split("/").at(-1) ??
    url
  );
}

function extractBody(html: string): string | undefined {
  const match = html.match(
    /<div class=["']field-item even["'] property=["']content:encoded["']>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>\s*<div class=["']clear["']><\/div>/i
  );
  const body = clean(match?.[1]);
  return body || undefined;
}

function fieldFromPlain(plain: string, label: string, nextLabels: string[]): string | undefined {
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedNext = nextLabels.map((item) => item.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const match = plain.match(new RegExp(`${escapedLabel}:\\s*([\\s\\S]*?)\\s+(?:${escapedNext}):`, "i"));
  return match?.[1]?.replace(/\s+/g, " ").trim() || undefined;
}

function postedAtFromHtml(html: string): string | undefined {
  const value = metaContent(html, "article:published_time");

  if (!value) {
    return undefined;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
}

function isFresh(postedAt: string, nowMs: number): boolean {
  const parsed = Date.parse(postedAt);
  return Number.isFinite(parsed) && nowMs - parsed <= maxLeadAgeMs && parsed - nowMs <= 24 * 60 * 60 * 1000;
}

function relevantExcerpt(description: string): string {
  const lower = description.toLowerCase();
  const matchIndex = lower.search(/retouch|e-commerce imagery|ecommerce imagery|product images|photoshop|lightroom/);

  if (matchIndex < 0) {
    return description;
  }

  const start = Math.max(0, description.lastIndexOf(".", Math.max(matchIndex - 180, 0)) + 1);
  return description.slice(start, Math.min(description.length, matchIndex + 900)).trim();
}

function isRelevant(title: string, description: string): boolean {
  const titleHasRetouch = titleRetouchPattern.test(title);

  if (titleNoisePattern.test(title) && !titleHasRetouch) {
    return false;
  }

  return titleHasRetouch && bodyRetouchPattern.test(`${title}\n${description}`);
}

export function fashionWorkieDetailToLead(url: string, html: string, nowMs = Date.now()): RawLead | undefined {
  const title = metaContent(html, "og:title") ?? metaContent(html, "title");
  const canonical = canonicalUrl(html, url);
  const postedAt = postedAtFromHtml(html);
  const description = extractBody(html) ?? metaContent(html, "og:description") ?? metaContent(html, "description");

  if (!title || !postedAt || !description || !isFresh(postedAt, nowMs) || !isRelevant(title, description)) {
    return undefined;
  }

  const plain = clean(html);
  const author = fieldFromPlain(plain, "Company / Organisation / Artist Name", [
    "Area of Fashion",
    "Location",
    "Hours"
  ]);
  const jobType = fieldFromPlain(plain, "Type of Position", ["Company / Organisation / Artist Name"]);
  const location = fieldFromPlain(plain, "Location", ["Hours", "Experience", "Website", "Deadline"]);
  const deadline = fieldFromPlain(plain, "Deadline", ["Ad Expires In", "About"]);
  const body = [
    relevantExcerpt(description),
    author ? `Company: ${author}` : undefined,
    jobType ? `Type: ${jobType}` : undefined,
    location ? `Location: ${location}` : undefined,
    deadline ? `Deadline: ${deadline}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: listingId(html, canonical),
    title,
    body,
    url: canonical,
    author,
    postedAt,
    deadline,
    languageHint: "en",
    metadata: {
      source: "fashionworkie",
      postedAtKnown: true,
      location: location ?? null,
      jobType: jobType ?? null,
      countryFocus: "UK",
      requiresWorkAuthorizationCheck: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

function searchUrl(query: string): string {
  const url = new URL("/listing-search", baseUrl);
  url.searchParams.set("search_api_views_fulltext", query);
  return url.toString();
}

function listingLinks(html: string): string[] {
  return [
    ...new Set(
      [...html.matchAll(/href=["']([^"']*\/job\/[^"']+)["'][^>]*>/gi)]
        .map((match) => absoluteUrl(decodeHtml(match[1]), baseUrl).replace(/\?.*$/, ""))
        .filter((url) => !url.includes("/jobs") && !url.includes("/job-search"))
    )
  ];
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const currentIndex = index;
      index += 1;
      results[currentIndex] = await mapper(items[currentIndex]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

export const fashionWorkieConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Fashion Workie retouch jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичный Fashion Workie listing search + detail pages по retoucher/retouch",
    notes:
      "EN/UK fashion job-board слой. Импортируем только прямые Retoucher роли с известной article:published_time; photographer/graphic/video шум отсекается."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const links = new Set<string>();

    for (const query of searchQueries) {
      const response = await fetch(searchUrl(query), {
        signal: AbortSignal.timeout(20_000),
        headers: {
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
      });

      if (!response.ok) {
        throw new Error(`Fashion Workie search ${response.status}`);
      }

      for (const link of listingLinks(await response.text())) {
        links.add(link);
      }
    }

    const details = await mapWithConcurrency([...links].slice(0, 30), 4, async (url) => {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(20_000),
        headers: {
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
      });

      if (!response.ok) {
        return undefined;
      }

      return fashionWorkieDetailToLead(url, await response.text());
    });

    const leads = new Map<string, RawLead>();

    for (const lead of details) {
      if (lead) {
        leads.set(lead.externalId, lead);
      }
    }

    cachedLeads = [...leads.values()];
    lastFetchAt = Date.now();
    return cachedLeads;
  }
};
