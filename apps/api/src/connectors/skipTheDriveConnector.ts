import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, decodeHtml, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type SkipTheDriveJob = {
  id: string;
  title: string;
  url: string;
  company?: string;
  description?: string;
  dateText?: string;
  postedAt?: string;
};

const baseUrl = "https://www.skipthedrive.com";
const sourceUrls = [
  "https://www.skipthedrive.com/?s=photo+retoucher&orderby=date",
  "https://www.skipthedrive.com/?s=digital+retoucher&orderby=date",
  "https://www.skipthedrive.com/?s=photo+editor&orderby=date",
  "https://www.skipthedrive.com/?s=image+editor&orderby=date",
  "https://www.skipthedrive.com/?s=photo+editing&orderby=date"
];
const maxLeadAgeMs = 45 * 24 * 60 * 60 * 1000;
const retoucherTitlePattern = /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|retoucher)\b/i;
const photoEditorTitlePattern =
  /\b(?:photo\s+editor|image\s+editor|lightroom\s+editor|wedding\s+photo\s+editor|ecommerce\s+photo\s+editor|product\s+photo\s+editor)\b/i;
const supportingRetouchPattern =
  /\b(?:retouch(?:ing)?|photo\s+editing|image\s+editing|lightroom|photoshop|capture\s+one|color\s+correction|colour\s+correction|background\s+(?:cleanup|removal|clean-up)|product\s+photos?|ecommerce\s+(?:photos?|images?)|digital\s+imaging|post[-\s]?production)\b/i;
const hardNoisePattern =
  /\b(?:photographer|videographer|video|motion|after\s+effects|illustrator|adobe\s+specialist|ai\s+trainer|technical\s+editor|medical\s+editor|copy\s+editor|content\s+editor|editorial|writer|proofreader|security|graphic\s+designer|visual\s+designer|brand\s+designer|art\s+director|photo\s+lab|photo\s+booth)\b/i;

function clean(value?: string): string {
  return htmlToText(decodeHtml(value ?? "")).replace(/\s+/g, " ").trim();
}

function firstMatch(block: string, pattern: RegExp): string | undefined {
  return block.match(pattern)?.[1];
}

function isFresh(postedAt: string): boolean {
  return Date.now() - new Date(postedAt).getTime() <= maxLeadAgeMs;
}

function isRelevant(job: SkipTheDriveJob): boolean {
  const text = `${job.title}\n${job.description ?? ""}`;

  if (!job.title || hardNoisePattern.test(text)) {
    return false;
  }

  return retoucherTitlePattern.test(job.title) || (photoEditorTitlePattern.test(job.title) && supportingRetouchPattern.test(text));
}

export function parseSkipTheDriveJobs(html: string): SkipTheDriveJob[] {
  const jobs: SkipTheDriveJob[] = [];

  for (const block of html
    .split(/<article\b/g)
    .slice(1)
    .map((chunk) => `<article${chunk}`)) {
    if (!/\btype-job\b/.test(block)) {
      continue;
    }

    const id = firstMatch(block, /\bid="post-(\d+)"/);
    const link = block.match(/<h2 class="post-title entry-title">\s*<a href="([^"]+)">([\s\S]*?)<\/a>\s*<\/h2>/i);
    const postedAt = firstMatch(block, /<time datetime="([^"]+)"/i);

    if (!id || !link || !postedAt) {
      continue;
    }

    jobs.push({
      id,
      url: absoluteUrl(decodeHtml(link[1]), baseUrl),
      title: clean(link[2]),
      company: clean(firstMatch(block, /custom_fields_company_name_display_search_results[^>]*>([\s\S]*?)<\/span>/i)),
      dateText: clean(firstMatch(block, /custom_fields_job_date_display_search_results[\s\S]*?<\/span>\s*&nbsp;([\s\S]*?)<\/span>/i)),
      description: clean(firstMatch(block, /<span class="excerpt_part">([\s\S]*?)<\/span>/i)),
      postedAt: new Date(`${postedAt}T00:00:00.000Z`).toISOString()
    });
  }

  return jobs;
}

export function skipTheDriveJobToLead(job: SkipTheDriveJob): RawLead | undefined {
  if (!job.postedAt || !isFresh(job.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const body = [job.description, job.dateText ? `Listed: ${job.dateText}` : undefined].filter(Boolean).join("\n");
  const lead: RawLead = {
    sourceId: "skipthedrive-photo-jobs",
    externalId: job.id,
    title: job.title,
    body: body || job.title,
    url: job.url,
    author: job.company,
    postedAt: job.postedAt,
    languageHint: "en",
    metadata: {
      source: "skipthedrive",
      postedAtKnown: true,
      dateText: job.dateText ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const skipTheDriveConnector: LeadConnector = {
  source: {
    id: "skipthedrive-photo-jobs",
    title: "SkipTheDrive photo jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичная HTML-выдача SkipTheDrive search с датированными job cards и строгим photo-retouch фильтром",
    notes:
      "EN remote job-board слой без ключа. Текущая выдача шумит photographer/editorial/AI trainer ролями, поэтому импортируются только прямые photo retoucher/photo editor роли с retouch/photo-editing сигналом."
  },
  async collect() {
    const leads = new Map<string, RawLead>();

    for (const url of sourceUrls) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(20_000),
        headers: {
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
      });

      if (!response.ok) {
        throw new Error(`SkipTheDrive ${response.status}`);
      }

      for (const job of parseSkipTheDriveJobs(await response.text())) {
        const lead = skipTheDriveJobToLead(job);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
