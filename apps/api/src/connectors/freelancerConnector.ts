import type { RawLead } from "../types.js";
import type { LeadConnector } from "./types.js";

export type FreelancerProject = {
  id: number;
  title: string;
  description?: string;
  preview_description?: string;
  seo_url?: string;
  submitdate?: number;
  time_submitted?: number;
  time_updated?: number;
  budget?: {
    minimum?: number;
    maximum?: number;
  };
  currency?: {
    code?: string;
    sign?: string;
    name?: string;
  };
};

type FreelancerResponse = {
  status: string;
  result?: {
    projects?: FreelancerProject[];
  };
};

const queries = [
  "photo retouching",
  "photo retoucher",
  "photoshop editing",
  "product photo editing",
  "photo restoration",
  "background removal",
  "color correction"
];

const directPhotoWorkPatterns = [
  /\bphoto\s+retouch(?:ing|er)?\b/i,
  /\bretouch(?:ing)?\s+(?:\w+\s+){0,4}photos?\b/i,
  /\b(?:professional\s+)?photo\s+edit(?:ing|or)?\b/i,
  /\bimage\s+edit(?:ing|or)?\b/i,
  /\bpicture\s+edit(?:ing|or)?\b/i,
  /\bproduct\s+(?:photos?|images?)\s+(?:retouch(?:ing)?|edit(?:ing)?|background|cleanup|clean-up|touch-?up|cut\s*out)\b/i,
  /\b(?:background\s+removal|remove\s+(?:the\s+)?background|white\s+background|transparent\s+background)\b/i,
  /\b(?:color|colour)\s+correction\b/i,
  /\bphoto\s+restoration\b/i,
  /\brestore\s+(?:old\s+)?photos?\b/i,
  /\bphoto\s+enhancement\b/i,
  /\benhance\s+(?:a\s+|the\s+)?photos?\b/i,
  /\bskin\s+retouch(?:ing)?\b/i,
  /\bportrait\s+retouch(?:ing)?\b/i,
  /\bwedding\s+photos?\s+(?:edit(?:ing)?|retouch(?:ing)?|color\s+correction)\b/i,
  /\bfamily\s+photos?\s+(?:edit(?:ing)?|retouch(?:ing)?|restoration)\b/i,
  /\bfood\s+(?:&|and)?\s*(?:beverage\s+)?photo\s+retouch(?:ing)?\b/i,
  /\blightroom\s+(?:edit(?:ing)?|retouch(?:ing)?|color\s+correction)\b/i,
  /\b(?:remove|removing)\s+(?:logo\s+)?watermarks?\s+from\s+photos?\b/i,
  /\bobject\s+removal\s+(?:from|in)\s+photos?\b/i
];

const absoluteNoisePatterns = [
  /\b(?:developer|automation|script|bot|scraper|api|website|web\s+app|shopify|wordpress)\b/i,
  /\b(?:seo|keyword research|marketplace guidelines|seller account|virtual assistant|data entry|excel|spreadsheet)\b/i,
  /\b(?:social media management|instagram management|affiliate|influencer|pinterest|tiktok|facebook ads?)\b/i,
  /\b(?:graphic design|ai design|logo design|poster design|banner|flyer|thumbnail|youtube|reels|video|vlog|animation|motion graphics)\b/i,
  /\b(?:commercial ad production|full-service commercial ad|cinematic video capture|final cut|sound design|licensed music|sfx|prores|premiere pro|davinci resolve)\b/i,
  /\b(?:photographer|photography|photo shoot|photoshoot|take\s+(?:a\s+)?photo|taking\s+(?:a\s+)?photo|simple product photo)\b/i,
  /\b(?:pdf form|comment writing|copywriting|translation|voice|audio|music|noise reduction|background noise|voice clarity|traffic noise)\b/i
];

const marketplaceNoisePatterns = [
  /\b(?:e-?bay|amazon|etsy|flipkart)\s+(?:listing|listings|store|seller|upload|automation|seo)\b/i,
  /\b(?:listing|listings)\s+(?:creation|optimization|optimisation|upload|uploads|seo)\b/i,
  /\b(?:product|item)\s+(?:listing|listings|upload|uploads|description|descriptions|catalogue|catalog)\b/i,
  /\b(?:keyword-rich title|etsy seo|search-friendly|alt text|13\s+tags|category,\s*attribute)\b/i
];

const marketplacePhotoEditOverridePatterns = [
  /\bproduct\s+(?:photo|image)s?\s+(?:retouch(?:ing)?|background\s+removal|touch-?up|cleanup|clean-up)\b/i,
  /\b(?:background\s+removal|remove\s+(?:the\s+)?background)\s+(?:for|from)\s+(?:product\s+)?(?:photos?|images?)\b/i,
  /\b(?:retouch(?:ing)?|touch-?up|cleanup|clean-up)\s+(?:for|of)\s+(?:product\s+)?(?:photos?|images?)\b/i
];

function budgetToString(project: FreelancerProject): string | undefined {
  const min = project.budget?.minimum;
  const max = project.budget?.maximum;

  if (!min && !max) {
    return undefined;
  }

  const currency = project.currency?.sign ?? project.currency?.code ?? "$";
  return max && max !== min ? `${currency}${min}-${max}` : `${currency}${min ?? max}`;
}

function projectUrl(project: FreelancerProject): string {
  if (project.seo_url) {
    return `https://www.freelancer.com/projects/${project.seo_url}`;
  }

  return `https://www.freelancer.com/projects/${project.id}`;
}

function dateFromProject(project: FreelancerProject): string {
  const seconds = project.time_submitted ?? project.submitdate ?? project.time_updated;
  return seconds ? new Date(seconds * 1000).toISOString() : new Date().toISOString();
}

function projectText(project: FreelancerProject): string {
  return `${project.title}\n${project.description ?? ""}\n${project.preview_description ?? ""}`;
}

export function isRelevantFreelancerProject(project: FreelancerProject): boolean {
  const text = projectText(project);
  const hasDirectPhotoWork = directPhotoWorkPatterns.some((pattern) => pattern.test(text));

  if (!hasDirectPhotoWork) {
    return false;
  }

  if (absoluteNoisePatterns.some((pattern) => pattern.test(text))) {
    return false;
  }

  const hasMarketplaceNoise = marketplaceNoisePatterns.some((pattern) => pattern.test(text));
  const hasMarketplacePhotoEditOverride = marketplacePhotoEditOverridePatterns.some((pattern) => pattern.test(text));

  return !hasMarketplaceNoise || hasMarketplacePhotoEditOverride;
}

export function freelancerProjectToLead(project: FreelancerProject, query: string): RawLead | undefined {
  if (!isRelevantFreelancerProject(project)) {
    return undefined;
  }

  return {
    sourceId: "freelancer-projects",
    externalId: String(project.id),
    title: project.title,
    body: project.description ?? project.preview_description ?? project.title,
    url: projectUrl(project),
    budget: budgetToString(project),
    postedAt: dateFromProject(project),
    languageHint: "en",
    metadata: {
      query,
      source: "freelancer"
    }
  };
}

export const freelancerConnector: LeadConnector = {
  source: {
    id: "freelancer-projects",
    title: "Freelancer projects",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method: "Freelancer public projects API with local relevance scoring",
    notes: "Источник шумный, поэтому результаты обязательно проходят скоринг и дедупликацию."
  },
  async collect() {
    const byId = new Map<number, RawLead>();

    for (const query of queries) {
      const url = new URL("https://www.freelancer.com/api/projects/0.1/projects/active/");
      url.searchParams.set("query", query);
      url.searchParams.set("limit", "12");
      url.searchParams.set("full_description", "true");

      const response = await fetch(url, {
        headers: {
          "User-Agent": "retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Freelancer API ${response.status}`);
      }

      const payload = (await response.json()) as FreelancerResponse;

      for (const project of payload.result?.projects ?? []) {
        const lead = freelancerProjectToLead(project, query);

        if (!lead || byId.has(project.id)) {
          continue;
        }

        byId.set(project.id, lead);
      }
    }

    return [...byId.values()];
  }
};
