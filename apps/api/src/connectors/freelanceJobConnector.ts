import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

const urls = [
  {
    url: "https://www.freelancejob.ru/vacancy/",
    sourceType: "vacancy"
  },
  {
    url: "https://www.freelancejob.ru/projects/",
    sourceType: "project"
  }
];

function links(html: string, type: "vacancy" | "project"): Array<{ url: string; title: string }> {
  const pattern =
    type === "vacancy"
      ? /href=["'](\/vacancy\/\d+\/)["'][^>]*>([\s\S]*?)<\/a>/gi
      : /href=["'](\/project\/\d+\/)["'][^>]*>([\s\S]*?)<\/a>/gi;

  return [...html.matchAll(pattern)]
    .map((match) => ({
      url: absoluteUrl(match[1], "https://www.freelancejob.ru"),
      title: htmlToText(match[2])
    }))
    .filter((item) => item.title.length > 2 && !/^\d+$/.test(item.title));
}

function externalId(url: string): string {
  return url.match(/\/(?:vacancy|project)\/(\d+)\//)?.[1] ?? url;
}

export const freelanceJobConnector: LeadConnector = {
  source: {
    id: "freelancejob-posts",
    title: "FreelanceJob posts",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичные проекты и вакансии FreelanceJob",
    notes: "Собираем публичные проекты/вакансии и фильтруем скорингом; ссылка ведет на страницу отклика."
  },
  async collect() {
    const leads = new Map<string, RawLead>();
    const errors: string[] = [];
    let successes = 0;

    for (const source of urls) {
      let response: Response;

      try {
        response = await fetch(source.url, {
          signal: AbortSignal.timeout(15_000),
          headers: {
            "User-Agent": "retouch-leads/0.1"
          }
        });
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
        continue;
      }

      if (!response.ok) {
        errors.push(`FreelanceJob ${response.status}`);
        continue;
      }

      successes += 1;
      const type = source.sourceType as "vacancy" | "project";

      for (const item of links(await response.text(), type)) {
        const id = `${type}-${externalId(item.url)}`;

        leads.set(id, {
          sourceId: "freelancejob-posts",
          externalId: id,
          title: item.title,
          body: item.title,
          url: item.url,
          postedAt: new Date().toISOString(),
          languageHint: "ru",
          metadata: {
            source: "freelancejob",
            type,
            postedAtKnown: false
          }
        });
      }
    }

    if (successes === 0 && errors.length > 0) {
      throw new Error(`FreelanceJob fetch failed: ${errors.join("; ")}`);
    }

    return [...leads.values()];
  }
};
