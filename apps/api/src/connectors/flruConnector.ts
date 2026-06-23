import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type JsonLdGraph = {
  "@graph"?: Array<{
    "@type"?: string;
    itemListElement?: Array<{
      url?: string;
      name?: string;
    }>;
  }>;
};

type ProductJsonLd = {
  "@type"?: string;
  name?: string;
  description?: string;
  offers?: {
    price?: string | number;
    priceCurrency?: string;
  };
};

const urls = [
  "https://www.fl.ru/projects/",
  "https://www.fl.ru/projects/category/dizajn/"
];

function jsonLdBlocks(html: string): string[] {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (match) => match[1]
  );
}

function itemListFromHtml(html: string): Array<{ url: string; name: string }> {
  const items: Array<{ url: string; name: string }> = [];

  for (const block of jsonLdBlocks(html)) {
    const payload = JSON.parse(block) as JsonLdGraph;
    const itemList = payload["@graph"]?.find((item) => item["@type"] === "ItemList");

    for (const item of itemList?.itemListElement ?? []) {
      if (item.url && item.name) {
        items.push({
          url: item.url,
          name: htmlToText(item.name)
        });
      }
    }
  }

  return items;
}

function externalId(url: string): string {
  return url.match(/\/projects\/(\d+)\//)?.[1] ?? url;
}

function shouldFetchDetails(title: string): boolean {
  return /ретуш|фото|фотошоп|изображ|картин|карточ|предмет|логотип|макет/i.test(title);
}

function parsePublishedAt(html: string): { postedAt: string; known: boolean } {
  const meta = html.match(/Опубликован\s+(\d{2})\.(\d{2})\.(\d{4})\s+в\s+(\d{2}):(\d{2})/);

  if (!meta) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const [, day, month, year, hour, minute] = meta;
  return { postedAt: new Date(`${year}-${month}-${day}T${hour}:${minute}:00+03:00`).toISOString(), known: true };
}

function priceToString(product: ProductJsonLd): string | undefined {
  const price = product.offers?.price;

  if (!price) {
    return undefined;
  }

  const amount = Number(price);
  if (!Number.isFinite(amount) || amount <= 0) {
    return undefined;
  }

  const currency = product.offers?.priceCurrency === "RUB" ? "₽" : product.offers?.priceCurrency ?? "₽";
  return `${amount.toLocaleString("ru-RU")} ${currency}`;
}

async function fetchProjectDetails(url: string): Promise<{
  body?: string;
  budget?: string;
  postedAt?: string;
  postedAtKnown?: boolean;
}> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "retouch-leads/0.1"
    }
  });

  if (!response.ok) {
    return {};
  }

  const html = await response.text();

  for (const block of jsonLdBlocks(html)) {
    const payload = JSON.parse(block) as ProductJsonLd;

    if (payload["@type"] === "Product") {
      const date = parsePublishedAt(html);
      return {
        body: payload.description ? htmlToText(payload.description) : undefined,
        budget: priceToString(payload),
        postedAt: date.postedAt,
        postedAtKnown: date.known
      };
    }
  }

  const date = parsePublishedAt(html);
  return {
    postedAt: date.postedAt,
    postedAtKnown: date.known
  };
}

export const flruConnector: LeadConnector = {
  source: {
    id: "flru-projects",
    title: "FL.ru projects",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичные страницы проектов FL.ru с JSON-LD ItemList",
    notes: "Собираем свежие проекты и фильтруем скорингом; ссылка ведет на страницу заказа для отклика."
  },
  async collect() {
    const leads = new Map<string, RawLead>();

    for (const url of urls) {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`FL.ru ${response.status}`);
      }

      const items = itemListFromHtml(await response.text());

      for (const item of items) {
        const id = externalId(item.url);
        const details = shouldFetchDetails(item.name) ? await fetchProjectDetails(item.url) : {};

        leads.set(id, {
          sourceId: "flru-projects",
          externalId: id,
          title: item.name,
          body: details.body ?? item.name,
          url: item.url,
          budget: details.budget,
          postedAt: details.postedAt ?? new Date().toISOString(),
          languageHint: "ru",
          metadata: {
            source: "flru",
            postedAtKnown: details.postedAtKnown === true
          }
        });
      }
    }

    return [...leads.values()];
  }
};
