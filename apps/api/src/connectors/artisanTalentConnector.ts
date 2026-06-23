import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type ArtisanTalentJob = {
  id?: number;
  title?: string;
  publicDescription?: string;
  dateLastPublished?: number | string;
  employmentType?: string;
  customText7?: string;
  customText13?: string;
  customText14?: string;
  customText15?: string;
  address?: {
    city?: string;
    state?: string;
    zip?: string;
  };
  publishedCategory?: {
    id?: number;
    name?: string;
  };
  isOpen?: boolean;
  isPublic?: number | boolean;
  isDeleted?: boolean;
};

type ArtisanTalentResponse = {
  data?: ArtisanTalentJob[];
};

const sourceId = "artisan-talent-photo-jobs";
const serviceBaseUrl = "https://public-rest42.bullhornstaffing.com:443/rest-services/16o7d";
const detailBaseUrl = "https://artisantalent.com/jobs/";
const queries = ["retoucher", "retouch", "photo", "photoshop", "image", "digital"];
const fields = [
  "id",
  "title",
  "publishedCategory(id,name)",
  "address(city,state,zip)",
  "customText7",
  "customText13",
  "customText14",
  "customText15",
  "employmentType",
  "dateLastPublished",
  "publicDescription",
  "isOpen",
  "isPublic",
  "isDeleted"
].join(",");
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 10 * 60 * 1000;
const directRolePattern =
  /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|retoucher|photo\s+editor|image\s+editor|ecommerce\s+photo\s+editor|product\s+photo\s+editor|digital\s+imaging\s+(?:artist|specialist)|photo\s+editing\s+specialist)\b/i;
const noisyRolePattern =
  /\b(?:graphic\s+designer|product\s+designer|visual\s+designer|ux|ui|social\s+media|content\s+(?:creator|manager|strategist)|video|trailer|motion|producer|director|coordinator|assistant|photographer|photo\s+shoot|photoshoot|copywriter|copy\s+editor|strategist|art\s+director|marketing)\b/i;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: number | string): { postedAt: string; known: boolean } {
  if (typeof value === "number" && Number.isFinite(value)) {
    const millis = value < 10_000_000_000 ? value * 1000 : value;
    const date = new Date(millis);

    return Number.isNaN(date.getTime())
      ? { postedAt: new Date().toISOString(), known: false }
      : { postedAt: date.toISOString(), known: true };
  }

  if (typeof value === "string" && value.trim()) {
    const date = new Date(value);

    if (!Number.isNaN(date.getTime())) {
      return { postedAt: date.toISOString(), known: true };
    }
  }

  return { postedAt: new Date().toISOString(), known: false };
}

function isRecent(postedAt: string, nowMs: number): boolean {
  return nowMs - Date.parse(postedAt) <= maxLeadAgeMs;
}

function isPublicJob(job: ArtisanTalentJob): boolean {
  return job.isOpen === true && job.isDeleted !== true && (job.isPublic === 1 || job.isPublic === true);
}

function location(job: ArtisanTalentJob): string | undefined {
  const customLocation = clean(job.customText7);
  const addressLocation = [job.address?.city, job.address?.state].filter(Boolean).join(", ");

  return customLocation || addressLocation || undefined;
}

function budgetFromDescription(description: string): string | undefined {
  const match = description.match(
    /\b(?:Salary(?:\/Rate)?|Hourly Pay Rate|Pay Rate|Rate):\s*([^|]+?)(?=\s+(?:To be considered|Start Date|Duration|Hours\/Week|Onsite|Laptop|Background|Drug Screen)|$)/i
  );

  return match ? clean(match[1]).slice(0, 120) : undefined;
}

function searchUrl(query: string): string {
  const url = new URL(`${serviceBaseUrl}/search/JobOrder`);
  const lucene = `(isOpen:1) AND (title:${query}* OR publicDescription:${query}* OR customText7:${query}*)`;

  url.searchParams.set("query", lucene);
  url.searchParams.set("fields", fields);
  url.searchParams.set("count", "20");
  url.searchParams.set("sort", "-dateLastPublished");
  url.searchParams.set("start", "0");
  return url.toString();
}

function isRelevant(job: ArtisanTalentJob): boolean {
  const title = clean(job.title);
  const category = clean(job.publishedCategory?.name);
  const roleText = [title, category].join(" ");

  if (!directRolePattern.test(roleText)) {
    return false;
  }

  return !noisyRolePattern.test(roleText);
}

export function artisanTalentJobToLead(
  job: ArtisanTalentJob,
  query = "retoucher",
  nowMs = Date.now()
): RawLead | undefined {
  const title = clean(job.title);
  const date = parseDate(job.dateLastPublished);

  if (!job.id || !title || !isPublicJob(job) || !date.known || !isRecent(date.postedAt, nowMs) || !isRelevant(job)) {
    return undefined;
  }

  const description = clean(job.publicDescription);
  const place = location(job);
  const category = clean(job.publishedCategory?.name);
  const body = [
    place ? `Location: ${place}` : undefined,
    job.employmentType ? `Type: ${clean(job.employmentType)}` : undefined,
    category ? `Category: ${category}` : undefined,
    job.customText13 ? `Industry: ${clean(job.customText13)}` : undefined,
    description
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: String(job.id),
    title,
    body: body || title,
    url: `${detailBaseUrl}${job.id}`,
    author: "Artisan Talent",
    budget: budgetFromDescription(description),
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "artisantalent",
      query,
      postedAtKnown: true,
      location: place ?? null,
      employmentType: job.employmentType ?? null,
      category: category || null,
      industry: job.customText13 ?? null,
      workMode: job.customText15 ?? null,
      requiresWorkAuthorizationCheck: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

async function searchArtisanTalent(query: string): Promise<ArtisanTalentJob[]> {
  const response = await fetch(searchUrl(query), {
    signal: AbortSignal.timeout(15_000),
    headers: {
      "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
      "Accept": "application/json",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });

  if (!response.ok) {
    throw new Error(`Artisan Talent search ${response.status}`);
  }

  const payload = (await response.json()) as ArtisanTalentResponse;
  return payload.data ?? [];
}

export const artisanTalentConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Artisan Talent photo jobs",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method: "Публичный Artisan Talent Bullhorn public-rest API по photo/retouch ключам",
    notes:
      "EN staffing/job-board слой. Live-проверка 2026-06-13: API доступен, но текущие photo/photoshop результаты - Graphic Designer/Trailer Editor/Art Director, поэтому импортируем только прямые retoucher/photo editor/image editor роли."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      for (const job of await searchArtisanTalent(query)) {
        const lead = artisanTalentJobToLead(job, query);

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
