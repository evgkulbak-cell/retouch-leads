import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type RemoteRocketshipJob = {
  id?: number | string;
  created_at?: string;
  roleTitle?: string;
  jobDescriptionSummary?: string;
  twoLineJobDescriptionSummary?: string;
  roleDescription?: string;
  roleRequirements?: string;
  companyName?: string;
  company?: {
    name?: string;
  };
  url?: string;
  slug?: string;
  employmentType?: string;
  location?: string;
  locationType?: string;
  salaryRange?: string | null;
};

type RemoteRocketshipPageProps = {
  initialJobOpenings?: RemoteRocketshipJob[];
};

type RemoteRocketshipNextData = {
  props?: {
    pageProps?: RemoteRocketshipPageProps;
  };
};

const sourceUrl = "https://www.remoterocketship.com/";
const sourceId = "remoterocketship-photo-jobs";
const maxLeadAgeMs = 30 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 15 * 60 * 1000;
let lastFetchAt = 0;

const retoucherTitlePattern =
  /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|retoucher|digital\s+imaging\s+artist)\b/i;
const photoEditorTitlePattern =
  /\b(?:photo\s+editor|image\s+editor|lightroom\s+editor|wedding\s+photo\s+editor|ecommerce\s+photo\s+editor|product\s+photo\s+editor)\b/i;
const supportingRetouchPattern =
  /\b(?:retouch(?:er|ing)?|photo\s+editing|image\s+editing|lightroom|capture\s+one|photoshop|color\s+correction|colour\s+correction|background\s+(?:cleanup|removal|clean-up)|product\s+photos?|ecommerce\s+(?:photos?|images?)|real\s+estate\s+photos?|digital\s+imaging|post[-\s]?production)\b/i;
const roleNoisePattern =
  /\b(?:photographer|videographer|video\s+editor|motion|animat|vfx|graphic\s+designer|visual\s+designer|brand\s+designer|product\s+designer|ui|ux|art\s+director|creative\s+director|marketing\s+manager|account\s+manager|sales|engineer|attorney|director)\b/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: string): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function companyName(job: RemoteRocketshipJob): string | undefined {
  return clean(job.companyName ?? job.company?.name) || undefined;
}

function isRelevant(job: RemoteRocketshipJob): boolean {
  const role = clean(job.roleTitle);
  const text = [
    role,
    job.jobDescriptionSummary,
    job.twoLineJobDescriptionSummary,
    job.roleDescription,
    job.roleRequirements
  ]
    .map(clean)
    .filter(Boolean)
    .join("\n");

  if (!role) {
    return false;
  }

  if (roleNoisePattern.test(role) && !retoucherTitlePattern.test(role)) {
    return false;
  }

  return retoucherTitlePattern.test(role) || (photoEditorTitlePattern.test(role) && supportingRetouchPattern.test(text));
}

function remoteRocketshipUrl(job: RemoteRocketshipJob): string {
  return job.slug ? `https://www.remoterocketship.com/remote-jobs/${encodeURIComponent(job.slug)}` : sourceUrl;
}

export function remoteRocketshipJobToLead(job: RemoteRocketshipJob): RawLead | undefined {
  const title = clean(job.roleTitle);
  const date = parseDate(job.created_at);
  const author = companyName(job);

  if (!job.id || !title || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    clean(job.twoLineJobDescriptionSummary),
    clean(job.jobDescriptionSummary),
    clean(job.roleDescription),
    clean(job.roleRequirements),
    author ? `Company: ${author}` : undefined,
    job.location ? `Location: ${clean(job.location)}` : undefined,
    job.employmentType ? `Type: ${clean(job.employmentType)}` : undefined,
    job.url ? `Apply: ${job.url}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: String(job.id),
    title,
    body: body || title,
    url: job.url ?? remoteRocketshipUrl(job),
    author,
    budget: clean(job.salaryRange ?? undefined) || undefined,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "remoterocketship",
      postedAtKnown: date.known,
      location: job.location ?? null,
      locationType: job.locationType ?? null,
      employmentType: job.employmentType ?? null,
      remoteRocketshipUrl: remoteRocketshipUrl(job)
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export function parseRemoteRocketshipJobs(html: string): RemoteRocketshipJob[] {
  const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);

  if (!match) {
    return [];
  }

  const data = JSON.parse(match[1]) as RemoteRocketshipNextData;
  return data.props?.pageProps?.initialJobOpenings ?? [];
}

export const remoteRocketshipConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "RemoteRocketship latest photo jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичная Next.js-выдача RemoteRocketship latest remote jobs с локальным photo-retouch фильтром",
    notes:
      "No-key EN remote job-board мониторинг. Страница широкая, поэтому импортируем только прямые retoucher/photo-editor/image-editor роли; sales/marketing/design/video/photographer шум отсекается."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`RemoteRocketship ${response.status}`);
    }

    lastFetchAt = Date.now();
    return parseRemoteRocketshipJobs(await response.text())
      .map(remoteRocketshipJobToLead)
      .filter((lead): lead is RawLead => Boolean(lead));
  }
};
