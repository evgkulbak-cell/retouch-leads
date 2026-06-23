import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type KworkWant = {
  id: number;
  name?: string;
  title?: string;
  description?: string;
  priceLimit?: string;
  date_create?: string;
  date_active?: string;
  user?: {
    username?: string;
  };
};

type KworkStateData = {
  wantsListData?: {
    pagination?: {
      data?: KworkWant[];
    };
  };
};

const queries = [
  "ретушь",
  "ретушер",
  "ретушь фото",
  "ретушь фотографии",
  "ретушь фотографий",
  "обработка фото",
  "обработка фотографий",
  "обработать фото",
  "обработать фотографию",
  "удалить блики",
  "убрать блик",
  "убрать фон фото",
  "удалить фон фото",
  "цветокоррекция фото",
  "старое фото",
  "улучшить фото",
  "улучшить фотографию",
  "предметная ретушь"
];

function projectSearchUrl(query: string): string {
  const url = new URL("https://kwork.ru/projects");
  url.searchParams.set("keyword", query);
  return url.toString();
}

function extractStateData(html: string): KworkStateData | undefined {
  const match = html.match(/window\.stateData=(\{[\s\S]*?\});window\.firebaseConfig=/);

  if (!match) {
    return undefined;
  }

  return JSON.parse(match[1]) as KworkStateData;
}

function parseKworkDate(value?: string): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(`${value.replace(" ", "T")}+03:00`);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function priceToString(value?: string): string | undefined {
  if (!value) {
    return undefined;
  }

  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? `${amount.toLocaleString("ru-RU")} ₽` : undefined;
}

export const kworkConnector: LeadConnector = {
  source: {
    id: "kwork-projects",
    title: "Kwork projects",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичная биржа проектов Kwork, данные из initial state страницы",
    notes: "Опрашиваем публичную страницу и фильтруем по скорингу. Ссылки ведут на страницу проекта, где ученик может откликнуться."
  },
  async collect() {
    const leads = new Map<string, RawLead>();

    for (const url of queries.map(projectSearchUrl)) {
      const html = await fetch(url, {
        headers: {
          "User-Agent": "retouch-leads/0.1"
        }
      }).then(async (response) => {
        if (!response.ok) {
          throw new Error(`Kwork ${response.status}`);
        }

        return response.text();
      });
      const wants = extractStateData(html)?.wantsListData?.pagination?.data ?? [];

      for (const want of wants) {
        const title = htmlToText(want.name ?? want.title ?? "");
        const body = htmlToText(want.description ?? title);

        if (!title) {
          continue;
        }

        const date = parseKworkDate(want.date_create ?? want.date_active);

        leads.set(String(want.id), {
          sourceId: "kwork-projects",
          externalId: String(want.id),
          title,
          body,
          url: `https://kwork.ru/projects/${want.id}/view`,
          author: want.user?.username,
          budget: priceToString(want.priceLimit),
          postedAt: date.postedAt,
          languageHint: "ru",
          metadata: {
            source: "kwork",
            postedAtKnown: date.known
          }
        });
      }
    }

    return [...leads.values()];
  }
};
