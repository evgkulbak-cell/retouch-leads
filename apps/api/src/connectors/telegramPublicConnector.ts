import type { RawLead } from "../types.js";
import { decodeHtml, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

const defaultChannels = [
  "vakansi_rus",
  "free_Design1",
  "seaofwork",
  "freelanceoffer",
  "designodromo",
  "ReferensFreelance",
  "designerworkchat",
  "FreelanceMirr",
  "neurodromo",
  "FreelanceBay",
  "workinbrand",
  "prodnn",
  "freten",
  "hyperappstore",
  "sova_freelance",
  "freelancetaverna",
  "workDesignIT",
  "freelance_zakazy",
  "freelance_design_work",
  "kwork_informer",
  "kwork_market",
  "yyyyelizs5smm_vakansii",
  "FreelancehuntProjects",
  "aivacansii",
  "aivacancychannel",
  "clientsworks"
];

const defaultKeywordSearchChannels = [
  "designerworkchat",
  "myeventhunter",
  "mirkreatorovjob",
  "metaboxwork",
  "SearchDesignerr",
  "pnshygf",
  "uidesingn"
];

const defaultFocusedKeywordSearchChannels = [
  "freelanceoffer",
  "FreelancehuntProjects",
  "seaofwork",
  "workDesignIT",
  "hyperappstore",
  "freten",
  "sova_freelance"
];

const defaultKeywordQueries = [
  "#ретушер",
  "#ретушь",
  "ретушер",
  "ретушёр",
  "ретушь фото",
  "ретушь портретов",
  "ретушь каталога",
  "обработка фото",
  "обработка фотографий",
  "обработать фото",
  "цветокоррекция фото",
  "убрать фон",
  "удалить фон",
  "заменить фон",
  "убрать блики",
  "удалить блики",
  "убрать предмет",
  "восстановить фото",
  "реставрация фото",
  "обтравка фото"
];
const defaultFocusedKeywordQueries = [
  "#ретушер",
  "ретушер",
  "ретушёр",
  "ретушь",
  "обработка фото",
  "обработать фото",
  "фотошоп",
  "цветокоррекция"
];
const maxPostAgeMs = 45 * 24 * 60 * 60 * 1000;
const directRetouchRequestPattern =
  /#ретуш[её]р|ретуш[её]р(?:а|ов|ы|ом)?|обработ(?:ать|ка|ку|кой|чик)?\s+(?:фото|фотограф|изображ)/i;
const photoEditingTaskPattern =
  /(?:цвет\s*кор|цветокоррекц|цветкоррекц|фотошоп(?:а|ом|е)?\s+(?:для|по)?\s*(?:фото|фотограф|кадр|изображ)|(?:сделать|нужно|необходимо|надо|ищу|ищем)\s+[^.\n]{0,120}(?:обработ(?:ать|ку|ка)|ретуш|цвет\s*кор|цветокоррекц|цветкоррекц)\s+[^.\n]{0,80}(?:фото|фотограф|кадр|изображ|портрет|предмет|каталог))/i;
const photoCleanupTaskPattern =
  /(?:(?:убрать|удалить|заменить|вырезать|почистить)\s+[^.\n]{0,80}(?:фон|блик|блики|объект|предмет|человек|людей|пятн|царапин|морщин)[^.\n]{0,80}(?:фото|фотограф|изображ|кадр|портрет|предмет|каталог|товар)|(?:фото|фотограф|изображ|кадр|портрет|предмет|каталог|товар)[^.\n]{0,80}(?:убрать|удалить|заменить|вырезать|почистить)\s+[^.\n]{0,80}(?:фон|блик|блики|объект|предмет|человек|людей|пятн|царапин|морщин)|(?:восстановить|отреставрировать|реставрация)\s+[^.\n]{0,80}(?:фото|фотограф|изображ|снимок)|(?:обтравка|обтравить)\s+[^.\n]{0,80}(?:фото|фотограф|изображ|предмет|товар|каталог))/i;
const retouchIntentPattern =
  /(?:ищу|ищем|нужен|нужна|нужны|требуется|требуются|в\s+поисках|разыскиваем)\s+[^.\n]{0,120}(?:ретуш[её]р|специалист[а-я\s-]+обработк[а-я\s-]+(?:фото|фотограф|изображ)|обработ(?:чик|ка)\s+(?:фото|фотограф|изображ)|цвет\s*кор|цветокоррекц|цветкоррекц)|(?:ретуш[её]р|специалист\s+по\s+обработке\s+(?:фото|фотограф|изображ)|обработка\s+(?:фото|фотограф|изображ))[^.\n]{0,120}(?:нужен|ищу|требуется|вакансия|контакт|портфолио|прайс|оплат|ставк|гонорар|удален|удалён)/i;
const retouchRoleTitlePattern =
  /^\s*(?:\d{1,2}[.)]\s*)?#?\s*(?:(?:главн|ведущ|senior|middle|junior|младш)[а-яa-z-]*\s+)?(?:ретуш[её]р|дизайнер\s*[-/]\s*ретуш[её]р|специалист\s+по\s+обработке\s+(?:фото|фотограф|изображ)|обработка\s+(?:фото|фотограф|изображ)|фотомонтаж[её]р|фотохудожник)(?=$|[\s:：.,/()\-])/i;
const nonRetouchLeadTitlePattern =
  /^\s*(?:\d{1,2}[.)]\s*)?#?\s*(?:(?:ищу|ищем|нужен|нужна|требуется|требуются|шука[єю]мо)\s+)?(?:арт[-\s]?директор|контент[-\s]?менеджер|smm|смм|графическ(?:ий|ого)\s+дизайнер(?:а)?|дизайнер(?:а)?|монтаж[её]р|фотограф(?:а)?)(?![^.\n]{0,80}ретуш)/i;
const keywordNoisePattern =
  /#вокал|вокалист|вокалистк|нужен\s+фотограф|нужна\s+фотограф|требуется\s+фотограф|шука[єю]мо\s+фотограф|фотограф\s+на\s+с[ъь]емк|фотограф\s+для\s+предметн|фотозйомк|фотос[ъь]емк|#фотос[ъь]емк|#видеограф|видеограф|smm|смм|контент[-\s]?менеджер|рилс\s*мейкер|рилсмейкер|reels\s*maker|#монтаж[её]р|монтаж[её]р|монтаж\s+(?:роликов|видео|видеороликов)|длинных\s+видео|youtube|ютуб|ai[-\s]*дизайнер|#aiдизайнер|ai[-\s]*художник|ai[-\s]*ретуш[её]р|видеомейкер|video\s*maker|age[-\s]?progression|замена\s+одежд|image-to-image|imagetovideo|рендер|рендеров|вакансии\s+недели|ставить\s+тз\s+фотографам\s+и\s+ретуш[её]рам|контролировать\s+с[ъь]ёмки\s+и\s+постпродакшн|карточк[аи]\s+товар(?:а|ов)?|маркетплейс|инфографик|убрать\s+бель[её]|дорисовать[^.\n]{0,80}част[ьи]\s+тела|замен[ауы]\s+лица/i;
const multiRoleHeaderPattern =
  /^\s*(?:\d{1,2}[.)]\s*)?#?\s*(?:ретуш[её]р|дизайнер|графдизайнер|ai[-\s]?дизайнер|smm|смм|монтаж[её]р|видеограф|фотограф|вокал|вокалист|таргетолог|директолог|вебмастер|контент[-\s]?менеджер|продюсер|копирайтер|иллюстратор)(?=$|[\s:：.,/()\-])/i;
const retouchRoleHeaderPattern =
  /^\s*(?:\d{1,2}[.)]\s*)?#?\s*(?:ретуш[её]р|специалист\s+по\s+обработке\s+(?:фото|фотограф|изображ)|обработка\s+(?:фото|фотограф|изображ))(?=$|[\s:：.,/()\-])/i;

type EnvLike = Record<string, string | undefined>;

function dedupeList(items: string[]): string[] {
  const seen = new Set<string>();
  const result = [];

  for (const item of items) {
    const key = item.toLowerCase();

    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }

  return result;
}

function envList(name: string, env: EnvLike = process.env): string[] {
  return (env[name] ?? "")
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function normalizeTelegramChannel(value: string): string | undefined {
  const trimmed = value.trim();
  const urlMatch = trimmed.match(/(?:https?:\/\/)?t\.me\/(?:s\/)?([^/?#\s]+)/i);
  const candidate = (urlMatch?.[1] ?? trimmed).replace(/^@+/, "").trim();

  if (!/^[a-zA-Z0-9_]{4,}$/.test(candidate)) {
    return undefined;
  }

  return candidate;
}

function envChannelList(name: string, env: EnvLike = process.env): string[] {
  return envList(name, env)
    .map(normalizeTelegramChannel)
    .filter((channel): channel is string => Boolean(channel));
}

function configuredList(
  defaults: string[],
  overrideName: string,
  extraName: string,
  env: EnvLike = process.env
): string[] {
  const override = envList(overrideName, env);
  const extra = envList(extraName, env);
  return dedupeList(override.length > 0 ? override : [...defaults, ...extra]);
}

function configuredChannelList(
  defaults: string[],
  overrideName: string,
  extraName: string,
  env: EnvLike = process.env
): string[] {
  const override = envChannelList(overrideName, env);
  const extra = envChannelList(extraName, env);
  return dedupeList(override.length > 0 ? override : [...defaults, ...extra]);
}

export function telegramPublicChannels(env: EnvLike = process.env): string[] {
  return configuredChannelList(defaultChannels, "TELEGRAM_PUBLIC_CHANNELS", "TELEGRAM_PUBLIC_EXTRA_CHANNELS", env);
}

export function telegramKeywordChannels(env: EnvLike = process.env): string[] {
  return configuredChannelList(
    defaultKeywordSearchChannels,
    "TELEGRAM_KEYWORD_CHANNELS",
    "TELEGRAM_KEYWORD_EXTRA_CHANNELS",
    env
  );
}

export function telegramKeywordQueries(env: EnvLike = process.env): string[] {
  return configuredList(defaultKeywordQueries, "TELEGRAM_KEYWORD_QUERIES", "TELEGRAM_KEYWORD_EXTRA_QUERIES", env);
}

export function telegramFocusedKeywordChannels(env: EnvLike = process.env): string[] {
  return configuredChannelList(
    defaultFocusedKeywordSearchChannels,
    "TELEGRAM_FOCUSED_KEYWORD_CHANNELS",
    "TELEGRAM_FOCUSED_KEYWORD_EXTRA_CHANNELS",
    env
  );
}

export function telegramFocusedKeywordQueries(env: EnvLike = process.env): string[] {
  return configuredList(
    defaultFocusedKeywordQueries,
    "TELEGRAM_FOCUSED_KEYWORD_QUERIES",
    "TELEGRAM_FOCUSED_KEYWORD_EXTRA_QUERIES",
    env
  );
}

function dedupeRequests(requests: Array<{ channel: string; query?: string }>): Array<{ channel: string; query?: string }> {
  const seen = new Set<string>();
  const result = [];

  for (const request of requests) {
    const key = `${request.channel.toLowerCase()}\n${request.query?.toLowerCase() ?? ""}`;

    if (!seen.has(key)) {
      seen.add(key);
      result.push(request);
    }
  }

  return result;
}

export function buildTelegramRequests(env: EnvLike = process.env): Array<{ channel: string; query?: string }> {
  const queries = telegramKeywordQueries(env);
  const focusedQueries = telegramFocusedKeywordQueries(env);

  return dedupeRequests([
    ...telegramPublicChannels(env).map((channel) => ({ channel })),
    ...telegramKeywordChannels(env).flatMap((channel) => queries.map((query) => ({ channel, query }))),
    ...telegramFocusedKeywordChannels(env).flatMap((channel) => focusedQueries.map((query) => ({ channel, query })))
  ]);
}

function telegramText(value: string): string {
  return decodeHtml(value)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function firstLine(text: string): string {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .find(Boolean) ?? text.slice(0, 100);
}

function compactTitle(text: string): string {
  const line = firstLine(text).replace(/^#[\p{L}\p{N}_-]+\s*/gu, "").trim();
  return line.length > 120 ? `${line.slice(0, 119).trim()}…` : line || "Telegram-заявка";
}

function parseBudget(text: string): string | undefined {
  const match = text.match(
    /(?:бюджет|оплата|ставка|гонорар|зп|зарплата|оклад)\s*[:：-]?\s*([^\n]{0,80}(?:₽|руб|р\.|usd|\$|€|eur|грн)[^\n]{0,50})/i
  );
  return match ? htmlToText(match[1]).replace(/\s+/g, " ").trim() : undefined;
}

function parseDeadline(text: string): string | undefined {
  const match = text.match(/(?:срок|дедлайн|deadline)\s*[:：-]?\s*([^\n]{3,80})/i);
  return match ? htmlToText(match[1]).replace(/\s+/g, " ").trim() : undefined;
}

function directUrlFromBlock(block: string, text: string, fallback: string): string {
  for (const match of block.matchAll(/href="([^"]+)"/g)) {
    const url = decodeHtml(match[1]);
    const kworkProjectId = url.match(/https?:\/\/kwork\.ru\/projects\/(\d+)/i)?.[1];

    if (kworkProjectId) {
      return `https://kwork.ru/projects/${kworkProjectId}/view`;
    }
  }

  const kworkProjectId = text.match(/(?:проект|project)\s*[:#№-]?\s*(\d{5,})/i)?.[1];

  if (kworkProjectId && /kwork|кворк/i.test(text)) {
    return `https://kwork.ru/projects/${kworkProjectId}/view`;
  }

  return fallback;
}

function parsePosts(html: string, channel: string): RawLead[] {
  const leads: RawLead[] = [];

  for (const block of html
    .split(/<div class="tgme_widget_message_wrap\b/g)
    .slice(1)
    .map((chunk) => `<div class="tgme_widget_message_wrap${chunk}`)) {
    const dataPost = block.match(/data-post="([^"]+)"/)?.[1];
    const rawText = block.match(/<div class="tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/)?.[1];

    if (!dataPost || !rawText) {
      continue;
    }

    const text = telegramText(rawText);
    const datetime = block.match(/datetime="([^"]+)"/)?.[1];
    const postUrl = `https://t.me/${dataPost}`;
    const url = directUrlFromBlock(block, text, postUrl);

    leads.push({
      sourceId: "telegram-public-watchlist",
      externalId: dataPost,
      title: compactTitle(text),
      body: text,
      url,
      author: `@${channel}`,
      budget: parseBudget(text),
      deadline: parseDeadline(text),
      postedAt: datetime ? new Date(datetime).toISOString() : new Date().toISOString(),
      languageHint: "ru",
      metadata: {
        source: "telegram",
        channel,
        postUrl,
        postedAtKnown: Boolean(datetime)
      }
    });
  }

  return leads;
}

function splitMultiRoleSections(text: string): string[] {
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const headerIndexes = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => multiRoleHeaderPattern.test(line))
    .map(({ index }) => index);

  if (headerIndexes.length < 2) {
    return [];
  }

  return headerIndexes.map((start, index) => {
    const end = headerIndexes[index + 1] ?? lines.length;
    return lines.slice(start, end).join("\n").trim();
  });
}

export function extractTelegramRetouchSegments(lead: RawLead): RawLead[] {
  const sections = splitMultiRoleSections(lead.body);

  if (sections.length === 0) {
    return [lead];
  }

  return sections
    .filter(
      (section) =>
        retouchRoleHeaderPattern.test(section) &&
        directRetouchRequestPattern.test(section) &&
        hasUsefulRetouchSectionDetails(section) &&
        !keywordNoisePattern.test(section)
    )
    .map((section, index) => ({
      ...lead,
      externalId: `${lead.externalId}#retouch-${index + 1}`,
      title: compactTitle(section),
      body: section,
      budget: parseBudget(section),
      deadline: parseDeadline(section),
      metadata: {
        ...lead.metadata,
        originalExternalId: lead.externalId,
        telegramSegment: index + 1
      }
    }));
}

function hasUsefulRetouchSectionDetails(section: string): boolean {
  const withoutHandlesAndTags = section
    .replace(/#[\p{L}\p{N}_-]+/gu, " ")
    .replace(/@[a-zA-Z0-9_]{4,}/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[№#\d().,/:;|+\-–—]+/g, " ");
  const wordCount = withoutHandlesAndTags.split(/\s+/).filter((word) => word.length >= 3).length;
  const hasMoney = /(?:₽|руб|р\.|usd|\$|€|eur|грн|\b\d+\s*(?:за\s+фото|\/\s*фото))/i.test(section);
  const hasContact = /@[a-zA-Z0-9_]{4,}|https?:\/\/|[\w.-]+@[\w.-]+\.\w+/i.test(section);
  const hasWorkContext = /(нужен|ищу|требуется|для\s+обработ|обработк|фото|фотограф|портрет|предмет|каталог|ретушь|прайс|срок|тест|оплат)/i.test(
    section
  );

  return wordCount >= 8 || hasMoney || (hasContact && hasWorkContext && wordCount >= 5);
}

function isFreshPost(lead: RawLead): boolean {
  return Date.now() - new Date(lead.postedAt).getTime() <= maxPostAgeMs;
}

export function isRelevantTelegramRetouchLead(lead: RawLead): boolean {
  const text = `${lead.title}\n${lead.body}`;
  const title = lead.title;
  const bodyFirstLine = firstLine(lead.body);

  if (
    keywordNoisePattern.test(text) ||
    nonRetouchLeadTitlePattern.test(title) ||
    nonRetouchLeadTitlePattern.test(bodyFirstLine)
  ) {
    return false;
  }

  return (
    retouchRoleTitlePattern.test(title) ||
    retouchRoleTitlePattern.test(bodyFirstLine) ||
    retouchIntentPattern.test(text) ||
    (directRetouchRequestPattern.test(text) && hasUsefulRetouchSectionDetails(text)) ||
    photoEditingTaskPattern.test(text) ||
    photoCleanupTaskPattern.test(text)
  );
}

async function fetchChannel(channel: string, query?: string): Promise<RawLead[]> {
  const url = new URL(`https://t.me/s/${channel}`);

  if (query) {
    url.searchParams.set("q", query);
  }

  const response = await fetch(url, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      "User-Agent": "retouch-leads/0.1"
    }
  });

  if (!response.ok) {
    throw new Error(`Telegram ${channel} ${response.status}`);
  }

  return parsePosts(await response.text(), channel)
    .filter(isFreshPost)
    .flatMap(extractTelegramRetouchSegments)
    .filter(isRelevantTelegramRetouchLead)
    .map((lead) => ({
      ...lead,
      metadata: {
        ...lead.metadata,
        searchQuery: query ?? null
      }
    }));
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const currentIndex = index;
      index += 1;
      results[currentIndex] = await mapper(items[currentIndex]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

export const telegramPublicConnector: LeadConnector = {
  source: {
    id: "telegram-public-watchlist",
    title: "Telegram public watchlist",
    kind: "telegram",
    languages: ["ru"],
    enabled: true,
    method: "Публичные HTML-ленты t.me/s по списку каналов",
    notes:
      "Читаем свежие публичные посты выбранных Telegram-каналов, плюс keyword search по ретушным ключам. Чаты и закрытые каналы требуют отдельного доступа."
  },
  async collect() {
    const leads = new Map<string, RawLead>();
    const requests = buildTelegramRequests();
    const batches = await mapWithConcurrency(requests, 6, async ({ channel, query }) =>
      fetchChannel(channel, query).catch(() => [])
    );

    for (const batch of batches) {
      for (const lead of batch) {
        leads.set(lead.externalId, lead);
      }
    }

    return [...leads.values()];
  }
};
