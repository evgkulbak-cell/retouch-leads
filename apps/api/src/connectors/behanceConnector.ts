import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, decodeHtml, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

const searchQueries = [
  "photo retoucher",
  "photo retouching",
  "retoucher",
  "photo editor",
  "photo editing",
  "image editor"
];
const directPhotoPattern =
  /(photo\s+retouch|photo\s+editor|photo\s+editing|image\s+editor|image\s+editing|retoucher|retouching|fashion\s+retouch|catalog\s+retouch|post-production\s+services|color\s+correction)/i;
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 60 * 60 * 1000;
let lastFetchAt = 0;

const months: Record<string, number> = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11
};

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function cleanCompany(value?: string): string | undefined {
  const company = clean(value).replace(/\s+Redirect\b.*$/i, "").trim();
  return company || undefined;
}

function decodeJsonString(value?: string): string | undefined {
  if (!value) {
    return undefined;
  }

  try {
    return JSON.parse(`"${value}"`) as string;
  } catch {
    return value.replaceAll("\\/", "/").replaceAll('\\"', '"').replaceAll("\\n", "\n");
  }
}

function jobDetailsScope(html: string): string {
  const index = html.indexOf('"jobDetails"');
  return index === -1 ? html : html.slice(index, index + 120_000);
}

function jsonString(scope: string, key: string): string | undefined {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = scope.match(new RegExp(`"${escapedKey}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, "i"));
  return decodeJsonString(match?.[1]);
}

function jsonNumber(scope: string, key: string): number | undefined {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const value = Number(scope.match(new RegExp(`"${escapedKey}"\\s*:\\s*(\\d+)`, "i"))?.[1]);
  return Number.isFinite(value) ? value : undefined;
}

function jsonNestedString(scope: string, objectKey: string, key: string): string | undefined {
  const escapedObjectKey = objectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = scope.match(
    new RegExp(`"${escapedObjectKey}"\\s*:\\s*\\{[\\s\\S]{0,1000}?"${escapedKey}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, "i")
  );
  return decodeJsonString(match?.[1]);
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

function parseBehanceDate(value: string | undefined): { postedAt: string; known: boolean } {
  const match = value?.match(/([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,\s+(\d{4})/);

  if (!match) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const [, monthName, day, year] = match;
  const month = months[monthName.toLowerCase()];

  if (month === undefined) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  return {
    postedAt: new Date(Date.UTC(Number(year), month, Number(day), 12, 0, 0)).toISOString(),
    known: true
  };
}

function parsePostedDate(html: string): { postedAt: string; known: boolean } {
  const text = clean(html);
  const match = text.match(/Date Posted\s+([A-Za-z]+\s+\d{1,2}(?:st|nd|rd|th)?,\s+\d{4})/);
  return parseBehanceDate(match?.[1]);
}

function parseJsonPostedDate(scope: string): { postedAt: string; known: boolean } {
  const postedOn = jsonNumber(scope, "postedOn");

  if (!postedOn) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  return { postedAt: new Date(postedOn * 1000).toISOString(), known: true };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function externalId(url: string): string {
  return url.match(/\/joblist\/[^/]+\/(\d+)\//)?.[1] ?? url;
}

function extractJobDescription(html: string): string | undefined {
  const match = html.match(/aria-label=["']Job Description["'][^>]*>([\s\S]*?)<div class=["']JobDetails-additionalInfo/i);
  return clean(match?.[1]);
}

function extractAdditionalInfo(html: string, label: string): string | undefined {
  const pattern = new RegExp(
    `<span class=["'][^"']*JobDetails-additionalInfoLabel[^"']*["']>${label}</span>\\s*<[^>]+class=["'][^"']*JobDetails-additionalInfoText[^"']*["'][^>]*>([\\s\\S]*?)</`,
    "i"
  );
  return clean(html.match(pattern)?.[1]) || undefined;
}

export function behanceDetailToLead(url: string, html: string): RawLead | undefined {
  const scope = jobDetailsScope(html);
  const title = jsonString(scope, "title") ?? metaContent(html, "title") ?? metaContent(html, "og:title");
  const description =
    clean(jsonString(scope, "description")) ||
    extractJobDescription(html) ||
    metaContent(html, "description") ||
    metaContent(html, "og:description");
  const company =
    cleanCompany(jsonNestedString(scope, "company", "name")) ??
    cleanCompany(jsonString(scope, "company")) ??
    cleanCompany(html.match(/<a[^>]+class=["'][^"']*JobDetails-employerName[^"']*["'][^>]*>([\s\S]*?)<\/a>/i)?.[1]);
  const location = jsonString(scope, "locationDisplay") ?? extractAdditionalInfo(html, "Job Location");
  const jobType = jsonString(scope, "jobType") ?? extractAdditionalInfo(html, "Job Type");
  const jsonDate = parseJsonPostedDate(scope);
  const date = jsonDate.known ? jsonDate : parsePostedDate(html);
  const creativeFields = [...html.matchAll(/aria-label=["']([^"']*Retouch[^"']*)["']/gi)]
    .map((match) => clean(match[1]))
    .filter(Boolean)
    .concat(
      [...scope.matchAll(/"name"\s*:\s*"((?:\\.|[^"\\])*Retouch(?:\\.|[^"\\])*)"/gi)]
        .map((match) => clean(decodeJsonString(match[1])))
        .filter(Boolean)
    )
    .join(", ");

  if (!title || !description || !date.known || !isFresh(date.postedAt)) {
    return undefined;
  }

  const haystack = [title, description, creativeFields].join(" ");

  if (!directPhotoPattern.test(haystack)) {
    return undefined;
  }

  const body = [
    description,
    creativeFields ? `Creative fields: ${creativeFields}` : undefined,
    jobType ? `Type: ${jobType}` : undefined,
    location ? `Location: ${location}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "behance-photo-jobs",
    externalId: externalId(url),
    title,
    body,
    url,
    author: company,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "behance",
      postedAtKnown: true,
      location: location ?? null,
      jobType: jobType ?? null,
      creativeFields: creativeFields || null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

function searchUrl(query: string): string {
  const url = new URL("https://www.behance.net/joblist");
  url.searchParams.set("search", query);
  return url.toString();
}

function listingLinks(html: string): string[] {
  const hrefLinks = [...html.matchAll(/href=["']([^"']*\/joblist\/(?:fulltime|freelance|internship)\/\d+\/[^"']+)["']/gi)]
    .map((match) => absoluteUrl(decodeHtml(match[1]), "https://www.behance.net").replace(/\?.*$/, ""));
  const jsonLinks = [...html.matchAll(/"url":"(https?:\\?\/\\?\/www\.behance\.net\\?\/joblist\\?\/(?:fulltime|freelance|internship)\\?\/\d+\\?\/(?:\\.|[^"\\])*)"/gi)]
    .map((match) => decodeJsonString(match[1]))
    .filter((url): url is string => Boolean(url))
    .map((url) => url.replace(/\?.*$/, ""));

  return [
    ...new Set(
      [...hrefLinks, ...jsonLinks]
        .filter((url) => !url.includes("/joblist?"))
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

export const behanceConnector: LeadConnector = {
  source: {
    id: "behance-photo-jobs",
    title: "Behance photo jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичный Behance joblist search + detail pages по photo retoucher/editor ключам",
    notes:
      "EN job-board слой с прямыми вакансиями ретушеров/фоторедакторов. Импортируем только карточки с известной Date Posted и прямым photo retouching/editor совпадением."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const links = new Set<string>();

    for (const query of searchQueries) {
      const response = await fetch(searchUrl(query), {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Behance search ${response.status}`);
      }

      for (const link of listingLinks(await response.text())) {
        links.add(link);
      }
    }

    const leads = new Map<string, RawLead>();
    const details = await mapWithConcurrency([...links].slice(0, 20), 4, async (url) => {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        return undefined;
      }

      return behanceDetailToLead(url, await response.text());
    });

    for (const lead of details) {
      if (lead) {
        leads.set(lead.externalId, lead);
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
