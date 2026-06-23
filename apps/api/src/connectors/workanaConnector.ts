import type { RawLead } from "../types.js";
import { decodeHtml, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type WorkanaSkill = {
  anchorText?: string;
};

type WorkanaResult = {
  slug?: string;
  title?: string;
  description?: string;
  authorName?: string;
  budget?: string;
  postedDate?: string;
  lastEmployerMessage?: string | null;
  publishedDate?: string;
  totalBids?: number;
  country?: string;
  skills?: WorkanaSkill[];
};

type WorkanaPayload = {
  resultDescription?: {
    count?: number;
  };
  results?: WorkanaResult[];
};

const sourceUrls = [
  "https://www.workana.com/en/jobs?skills=photo-editing",
  "https://www.workana.com/en/jobs?skills=photo-editing&page=2"
];
const maxLeadAgeMs = 90 * 24 * 60 * 60 * 1000;
const directPhotoPattern =
  /(retouch|photo editor|photo editing|image editing|product image|product photo|ecomm photo|e-commerce photo|background removal|color correction|photoshop|lightroom|wedding photo|real estate photo)/i;
const noisePattern =
  /(3d rendering|3d renderings|professional photographer|photographer needed|video and photo editor|video and photo editing|video editing services|skilled video|data entry|product description images)/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function extractResultsInitials(html: string): WorkanaPayload | undefined {
  const match = html.match(/:results-initials='([^']+)'/);

  if (!match) {
    return undefined;
  }

  return JSON.parse(decodeHtml(match[1])) as WorkanaPayload;
}

function titleFromHtml(value?: string): string {
  const decoded = decodeHtml(value ?? "");
  const titleAttribute = decoded.match(/\btitle="([^"]+)"/)?.[1];
  return clean(titleAttribute ?? decoded);
}

function parseRelativeDate(value?: string): { postedAt: string; known: boolean } {
  const normalized = (value ?? "").toLowerCase().trim();
  const now = Date.now();

  if (!normalized) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  if (normalized === "yesterday") {
    return { postedAt: new Date(now - 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  if (normalized === "last month") {
    return { postedAt: new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  const amount = Number(normalized.match(/\d+/)?.[0] ?? 1);

  if (normalized.includes("minute")) {
    return { postedAt: new Date(now - amount * 60 * 1000).toISOString(), known: true };
  }

  if (normalized.includes("hour")) {
    return { postedAt: new Date(now - amount * 60 * 60 * 1000).toISOString(), known: true };
  }

  if (normalized.includes("day")) {
    return { postedAt: new Date(now - amount * 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  if (normalized.includes("week")) {
    return { postedAt: new Date(now - amount * 7 * 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  if (normalized.includes("month")) {
    return { postedAt: new Date(now - amount * 30 * 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  return { postedAt: new Date().toISOString(), known: false };
}

function isFresh(postedAt: string): boolean {
  return Date.now() - new Date(postedAt).getTime() <= maxLeadAgeMs;
}

function projectUrl(result: WorkanaResult): string | undefined {
  return result.slug ? `https://www.workana.com/job/${result.slug}` : undefined;
}

function resultToLead(result: WorkanaResult): RawLead | undefined {
  const url = projectUrl(result);
  const title = titleFromHtml(result.title);

  if (!result.slug || !url || !title) {
    return undefined;
  }

  const skills = result.skills?.map((skill) => skill.anchorText).filter(Boolean).join(", ");
  const date = parseRelativeDate(result.postedDate);
  const textForFilter = [title, result.description, skills].filter(Boolean).join(" ");

  if (!isFresh(date.postedAt) || !directPhotoPattern.test(textForFilter) || noisePattern.test(textForFilter)) {
    return undefined;
  }

  const body = [clean(result.description), skills ? `Skills: ${skills}` : undefined].filter(Boolean).join("\n");

  return {
    sourceId: "workana-photo-editing",
    externalId: result.slug,
    title,
    body: body || title,
    url,
    author: result.authorName,
    budget: clean(result.budget) || undefined,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "workana",
      postedAtKnown: date.known,
      postedAgo: result.postedDate ?? null,
      lastEmployerMessage: result.lastEmployerMessage ?? null,
      totalBids: result.totalBids ?? null,
      country: result.country ?? null,
      skills: skills ?? null
    }
  };
}

export const workanaConnector: LeadConnector = {
  source: {
    id: "workana-photo-editing",
    title: "Workana photo editing jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичная выдача Workana Photo Editing из SSR props страницы",
    notes:
      "Собираем свежие EN/LatAm-проекты по photo editing. Перед реальным откликом нужно проверить аккаунт Workana, правила площадки и доступный payout."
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
        throw new Error(`Workana ${response.status}`);
      }

      for (const result of extractResultsInitials(await response.text())?.results ?? []) {
        const lead = resultToLead(result);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
