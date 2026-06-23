import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type TruelancerSkill = {
  name?: string;
};

type TruelancerProject = {
  id: number;
  title?: string;
  description?: string;
  created_at?: string;
  budget?: number;
  currency?: string;
  link?: string;
  jobTypeName?: string;
  total_proposals?: number;
  publicStatusName?: {
    displayvalue?: string;
  };
  skills?: TruelancerSkill[];
};

type TruelancerPayload = {
  props?: {
    pageProps?: {
      data?: {
        projects?: {
          data?: TruelancerProject[];
        };
      };
    };
  };
};

const sourceUrl = "https://www.truelancer.com/freelance-jobs/photo-image-editing-41-jobs";
const maxProjectAgeMs = 60 * 24 * 60 * 60 * 1000;

function extractNextData(html: string): TruelancerPayload | undefined {
  const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);

  if (!match) {
    return undefined;
  }

  return JSON.parse(match[1]) as TruelancerPayload;
}

function budgetToString(project: TruelancerProject): string | undefined {
  if (!project.budget || project.budget <= 0) {
    return undefined;
  }

  const currency = project.currency || "USD";
  const amount = project.budget.toLocaleString("en-US");
  return currency === "USD" ? `$${amount}` : `${amount} ${currency}`;
}

function isFreshProject(project: TruelancerProject): boolean {
  if (!project.created_at) {
    return true;
  }

  return Date.now() - new Date(project.created_at).getTime() <= maxProjectAgeMs;
}

function projectDate(project: TruelancerProject): { postedAt: string; known: boolean } {
  if (!project.created_at) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(project.created_at);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function parseProjects(html: string): RawLead[] {
  const projects = extractNextData(html)?.props?.pageProps?.data?.projects?.data ?? [];

  return projects
    .filter((project) => project.id && project.title && project.link && isFreshProject(project))
    .map((project) => {
      const skills = project.skills?.map((skill) => skill.name).filter(Boolean).join(", ");
      const body = [project.description, skills ? `Skills: ${skills}` : undefined].filter(Boolean).join("\n");
      const date = projectDate(project);

      return {
        sourceId: "truelancer-photo-editing",
        externalId: String(project.id),
        title: htmlToText(project.title ?? "Truelancer photo editing project"),
        body: htmlToText(body || project.title || ""),
        url: project.link,
        budget: budgetToString(project),
        postedAt: date.postedAt,
        languageHint: "en",
        metadata: {
          source: "truelancer",
          postedAtKnown: date.known,
          jobType: project.jobTypeName ?? null,
          status: project.publicStatusName?.displayvalue ?? null,
          proposals: project.total_proposals ?? null,
          skills: skills ?? null
        }
      } satisfies RawLead;
    });
}

export const truelancerConnector: LeadConnector = {
  source: {
    id: "truelancer-photo-editing",
    title: "Truelancer photo editing jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичная категория Truelancer Photo Image Editing из __NEXT_DATA__",
    notes:
      "Собираем свежие EN-проекты по photo editing/photo retouching. Перед реальным откликом нужно проверить аккаунт, правила площадки и доступный payout."
  },
  async collect() {
    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`Truelancer ${response.status}`);
    }

    return parseProjects(await response.text());
  }
};
