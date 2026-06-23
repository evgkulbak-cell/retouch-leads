import type { RawLead } from "../types.js";
import { extractHhSearchVacancies, hhSearchVacancyToLead } from "./hhConnector.js";
import type { LeadConnector } from "./types.js";

const sourceId = "zarplata-retoucher-jobs";
const queries = ["ретушер", "фотограф ретушер", "дизайнер ретушер", "обработка фото", "photoshop ретушь"];
const minFetchIntervalMs = 30 * 60 * 1000;
let lastFetchAt = 0;

function queryUrl(query: string): string {
  const url = new URL("https://zarplata.ru/search/vacancy");
  url.searchParams.set("text", query);
  url.searchParams.set("search_field", "name");
  url.searchParams.set("period", "30");
  url.searchParams.set("order_by", "publication_time");
  return url.toString();
}

export function zarplataSearchVacancyToLead(vacancy: Parameters<typeof hhSearchVacancyToLead>[0]): RawLead | undefined {
  return hhSearchVacancyToLead(vacancy, {
    sourceId,
    source: "zarplata",
    fallbackHost: "zarplata.ru"
  });
}

export const zarplataConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Zarplata.ru retoucher jobs",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичная SSR-выдача Zarplata.ru по ретушерским вакансиям с embedded vacancy JSON",
    notes:
      "HH-подобная выдача с датами publicationTime; собираем только свежие вакансии с прямым сигналом ретуши/обработки фото."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      const response = await fetch(queryUrl(query), {
        signal: AbortSignal.timeout(20_000),
        headers: {
          Accept: "text/html",
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Zarplata.ru search ${response.status}`);
      }

      for (const vacancy of extractHhSearchVacancies(await response.text())) {
        const lead = zarplataSearchVacancyToLead(vacancy);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
