import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type RobertHalfJob = {
  unique_job_number?: string;
  sf_jo_number?: string;
  jobtitle?: string;
  description?: string;
  skills?: string;
  functional_role?: string;
  date_posted?: string;
  date_end?: string;
  date_start?: string;
  country?: string;
  city?: string;
  stateprovince?: string;
  remote?: string;
  emptype?: string;
  payrate_min?: string;
  payrate_max?: string;
  payrate_period?: string;
  salary_currency?: string;
  job_detail_url?: string;
};

type RobertHalfInitialResults = {
  data?: {
    jobs?: RobertHalfJob[];
  };
};

const sourceUrls = [
  "https://www.roberthalf.com/us/en/jobs/all/photo-retoucher",
  "https://www.roberthalf.com/us/en/jobs/all/photo-editor"
];
const directRolePattern = /\b(product\s+photo\s+retoucher|photo\s+retoucher|photo\s+editor|image\s+retoucher)\b/i;
const nonRetouchRolePattern =
  /\b(graphic\s+designer|digital\s+designer|videographer|photographer|copy\s+editor|content\s+editor|content\s+manager|art\s+director|visual\s+designer|web\s+content\s+manager)\b/i;
const videoPattern = /\b(video|videographer|motion\s+graphics?|premiere\s+pro|after\s+effects|youtube|social\s+media)\b/i;
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 5 * 60 * 1000;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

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

function salary(job: RobertHalfJob): string | undefined {
  const min = Number(job.payrate_min);
  const max = Number(job.payrate_max);
  const currency = job.salary_currency || "USD";
  const period = job.payrate_period ? ` ${job.payrate_period}` : "";

  if (min > 0 && max > 0) {
    return `${currency} ${min} - ${max}${period}`;
  }

  if (min > 0) {
    return `${currency} from ${min}${period}`;
  }

  if (max > 0) {
    return `${currency} up to ${max}${period}`;
  }

  return undefined;
}

function location(job: RobertHalfJob): string | undefined {
  return [job.city, job.stateprovince, job.country].filter(Boolean).join(", ") || undefined;
}

function decodeJsSingleQuotedStringBody(value: string): string {
  let output = "";

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];

    if (char !== "\\") {
      output += char;
      continue;
    }

    index += 1;
    const escaped = value[index];

    if (escaped === "x") {
      output += String.fromCharCode(Number.parseInt(value.slice(index + 1, index + 3), 16));
      index += 2;
    } else if (escaped === "u") {
      output += String.fromCharCode(Number.parseInt(value.slice(index + 1, index + 5), 16));
      index += 4;
    } else if (escaped === "n") {
      output += "\n";
    } else if (escaped === "r") {
      output += "\r";
    } else if (escaped === "t") {
      output += "\t";
    } else if (escaped === "b") {
      output += "\b";
    } else if (escaped === "f") {
      output += "\f";
    } else {
      output += escaped ?? "";
    }
  }

  return output;
}

export function robertHalfInitialResults(html: string): RobertHalfInitialResults | undefined {
  const encoded = html.match(/aemSettings\.rh_job_search\.initialResults\s*=\s*JSON\.parse\('([\s\S]*?)'\);/)?.[1];

  if (!encoded) {
    return undefined;
  }

  return JSON.parse(decodeJsSingleQuotedStringBody(encoded)) as RobertHalfInitialResults;
}

export function robertHalfJobToLead(job: RobertHalfJob): RawLead | undefined {
  const title = clean(job.jobtitle);
  const functionalRole = clean(job.functional_role);
  const roleText = [title, functionalRole].join(" ");
  const date = parseDate(job.date_posted);
  const url = job.job_detail_url;

  if (
    !title ||
    !url ||
    !date.known ||
    !isFresh(date.postedAt) ||
    !directRolePattern.test(roleText) ||
    nonRetouchRolePattern.test(roleText) ||
    videoPattern.test(roleText)
  ) {
    return undefined;
  }

  const description = clean(job.description);
  const skills = clean(job.skills);
  const place = location(job);
  const body = [
    description,
    skills ? `Skills: ${skills}` : undefined,
    functionalRole ? `Role: ${functionalRole}` : undefined,
    job.emptype ? `Type: ${job.emptype}` : undefined,
    job.remote ? `Remote: ${job.remote}` : undefined,
    place ? `Location: ${place}` : undefined,
    job.date_end ? `Apply until: ${new Date(job.date_end).toISOString().slice(0, 10)}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "roberthalf-photo-jobs",
    externalId: job.unique_job_number ?? job.sf_jo_number ?? url,
    title,
    body: body || title,
    url,
    author: "Robert Half",
    budget: salary(job),
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "roberthalf",
      postedAtKnown: true,
      functionalRole: functionalRole || null,
      location: place ?? null,
      remote: job.remote ?? null,
      jobType: job.emptype ?? null,
      dateEnd: job.date_end ?? null,
      requiresWorkAuthorizationCheck: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const robertHalfConnector: LeadConnector = {
  source: {
    id: "roberthalf-photo-jobs",
    title: "Robert Half photo jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичная Robert Half jobs страница со встроенным initialResults JSON по photo retoucher/editor",
    notes:
      "EN staffing/job-board слой. Импортируем только вакансии, где title или functional_role прямо Photo Retoucher/Photo Editor; generic design/video/editor роли отсекаются."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();

    for (const url of sourceUrls) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Robert Half ${response.status}`);
      }

      for (const job of robertHalfInitialResults(await response.text())?.data?.jobs ?? []) {
        const lead = robertHalfJobToLead(job);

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
