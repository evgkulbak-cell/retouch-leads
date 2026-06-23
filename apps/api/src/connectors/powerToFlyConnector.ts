import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type PowerToFlyJob = {
  id?: number | string;
  title?: string;
  headline?: string;
  description?: string;
  location?: string;
  location_regions?: string[];
  employment_type?: string;
  published_on?: string;
  display_company_name?: string;
  company?: {
    name?: string;
  };
  required_skills?: Array<string | { name?: string; title?: string; skill?: string }>;
  custom_apply_url?: string;
  salary?: string;
};

type PowerToFlyResponse = {
  data?: PowerToFlyJob[];
};

const baseUrl = "https://powertofly.com";
const defaultQueries = ["photo retoucher", "retoucher", "photo editor"];
const maxLeadAgeMs = 45 * 24 * 60 * 60 * 1000;
const retoucherTitlePattern = /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|retoucher)\b/i;
const photoEditorTitlePattern = /\b(?:photo\s+editor|image\s+editor|lightroom\s+editor)\b/i;
const supportingRetouchPattern =
  /\b(?:photo\s+retouch|retouching|photo\s+editing|image\s+editing|lightroom|capture\s+one|photoshop|color\s+correction|colour\s+correction|ecommerce\s+photos?|product\s+photos?|digital\s+imaging|post[-\s]?production|background\s+removal)\b/i;
const hardNoisePattern =
  /\b(?:photographer|videographer|video|motion|animat|vfx|after\s+effects|premiere\s+pro|audio\s+post|art\s+director|creative\s+director|ux|ui|product\s+designer|graphic\s+designer|visual\s+designer|brand\s+designer|web\s+designer|accounting|attorney|legal|copy\s+editor|content\s+editor|writer|journalist|sales|business\s+development)\b/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function skillText(value: string | { name?: string; title?: string; skill?: string }): string {
  return typeof value === "string" ? clean(value) : clean(value.name ?? value.title ?? value.skill);
}

function detailUrl(id: string | number): string {
  return `${baseUrl}/jobs/detail/${id}`;
}

function isFresh(value: string): boolean {
  return Date.now() - Date.parse(value) <= maxLeadAgeMs;
}

function isRelevant(title: string, body: string): boolean {
  const text = `${title}\n${body}`;

  if (hardNoisePattern.test(text)) {
    return false;
  }

  return retoucherTitlePattern.test(title) || (photoEditorTitlePattern.test(title) && supportingRetouchPattern.test(text));
}

function searchUrl(query: string): string {
  const url = new URL("/api/v1/jobs/search/", baseUrl);
  url.searchParams.set("keywords", query);
  url.searchParams.set("location", "Remote");
  url.searchParams.set("page", "1");
  url.searchParams.set("per_page", "20");
  url.searchParams.set(
    "fields",
    [
      "id",
      "title",
      "headline",
      "description",
      "location",
      "location_regions",
      "employment_type",
      "published_on",
      "display_company_name",
      "company",
      "required_skills",
      "custom_apply_url",
      "salary"
    ].join(",")
  );
  return url.toString();
}

export function powerToFlyJobToLead(job: PowerToFlyJob): RawLead | undefined {
  const id = job.id;
  const title = clean(job.title);
  const description = clean(job.description);
  const headline = clean(job.headline);
  const skills = (job.required_skills ?? []).map((skill) => skillText(skill)).filter(Boolean);
  const body = [headline, description, skills.length ? `Skills: ${skills.join(", ")}` : undefined]
    .filter(Boolean)
    .join("\n");
  const postedAt = job.published_on ? new Date(job.published_on).toISOString() : "";

  if (!id || !title || !body || !postedAt || !isFresh(postedAt) || !isRelevant(title, body)) {
    return undefined;
  }

  return {
    sourceId: "powertofly-photo-jobs",
    externalId: String(id),
    title,
    body,
    url: job.custom_apply_url || detailUrl(id),
    author: clean(job.display_company_name ?? job.company?.name),
    budget: clean(job.salary),
    postedAt,
    languageHint: "en",
    metadata: {
      source: "powertofly",
      postedAtKnown: true,
      location: clean(job.location) || null,
      employmentType: clean(job.employment_type) || null,
      locationRegions: (job.location_regions ?? []).join(", ") || null
    }
  };
}

export const powerToFlyConnector: LeadConnector = {
  source: {
    id: "powertofly-photo-jobs",
    title: "PowerToFly photo jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичная PowerToFly jobs search API с датами публикации и жестким фильтром retoucher/photo editor",
    notes:
      "EN remote job-board слой. Поиск PowerToFly широкий, поэтому фотографы, видео, art director, legal/accounting/editorial шум отсекаются до импорта."
  },
  async collect() {
    const leads = new Map<string, RawLead>();

    for (const query of defaultQueries) {
      const response = await fetch(searchUrl(query), {
        signal: AbortSignal.timeout(15_000),
        headers: {
          Accept: "application/json",
          "User-Agent": "retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`PowerToFly ${response.status}`);
      }

      const payload = (await response.json()) as PowerToFlyResponse;

      for (const job of payload.data ?? []) {
        const lead = powerToFlyJobToLead(job);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
