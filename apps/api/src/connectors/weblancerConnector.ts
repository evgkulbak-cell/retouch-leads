import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

const sourceUrl = "https://www.weblancer.net/freelance/obrabotka-fotografii-21/";

const jobPattern =
  /\{\\"id\\":(\d+),\\"type\\":\\"(project|vacancy)\\",\\"name\\":\\"((?:\\\\.|[^\\])*)\\"[\s\S]*?\\"budget\\":(\d+)[\s\S]*?\\"bidding_time\\":(\d+)[\s\S]*?\\"status\\":\\"([^"\\]+)\\"[\s\S]*?\\"isUrgent\\":(true|false),\\"url\\":\\"([^"\\]+)\\"[\s\S]*?\\"snippet\\":\\"((?:\\\\.|[^\\])*)\\"/g;

function decodeJsonField(value: string): string {
  try {
    return JSON.parse(`"${value.replace(/"/g, '\\"')}"`) as string;
  } catch {
    return value
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, code) => String.fromCharCode(Number.parseInt(code, 16)))
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\");
  }
}

function budgetToString(value: string): string | undefined {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? `$${amount.toLocaleString("en-US")}` : undefined;
}

function parsePostedAt(value: string): { postedAt: string; known: boolean } {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && timestamp > 0
    ? { postedAt: new Date(timestamp * 1000).toISOString(), known: true }
    : { postedAt: new Date().toISOString(), known: false };
}

function extractJobs(html: string): RawLead[] {
  const start = html.indexOf('\\"jobs\\":[');

  if (start === -1) {
    return [];
  }

  const end = html.indexOf("</script>", start);
  const segment = html.slice(start, end === -1 ? undefined : end);
  const leads = new Map<string, RawLead>();

  for (const match of segment.matchAll(jobPattern)) {
    const [, id, type, rawTitle, rawBudget, rawPostedAt, status, urgent, rawUrl, rawSnippet] = match;

    if (status !== "opened") {
      continue;
    }

    const title = htmlToText(decodeJsonField(rawTitle));
    const body = htmlToText(decodeJsonField(rawSnippet));

    if (!title) {
      continue;
    }

    const date = parsePostedAt(rawPostedAt);

    leads.set(id, {
      sourceId: "weblancer-photo-processing",
      externalId: id,
      title,
      body: body || title,
      url: absoluteUrl(decodeJsonField(rawUrl), sourceUrl),
      budget: budgetToString(rawBudget),
      postedAt: date.postedAt,
      languageHint: "mixed",
      metadata: {
        source: "weblancer",
        postedAtKnown: date.known,
        type,
        status,
        urgent: urgent === "true",
        category: "obrabotka-fotografii-21"
      }
    });
  }

  return [...leads.values()];
}

export const weblancerConnector: LeadConnector = {
  source: {
    id: "weblancer-photo-processing",
    title: "Weblancer photo processing",
    kind: "marketplace",
    languages: ["ru", "en", "mixed"],
    enabled: true,
    method: "Публичная категория Weblancer «Обработка фотографий»",
    notes: "Собираем открытые проекты из публичного state страницы категории и фильтруем скорингом; ссылка ведет на страницу заказа."
  },
  async collect() {
    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`Weblancer ${response.status}`);
    }

    return extractJobs(await response.text());
  }
};
