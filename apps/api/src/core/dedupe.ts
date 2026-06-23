import { createHash } from "node:crypto";
import type { RawLead } from "../types.js";
import { normalizeSearchText } from "./language.js";

export function canonicalizeUrl(url?: string): string | undefined {
  if (!url) {
    return undefined;
  }

  try {
    const parsed = new URL(url);
    for (const key of [...parsed.searchParams.keys()]) {
      if (key.startsWith("utm_") || key === "fbclid" || key === "gclid") {
        parsed.searchParams.delete(key);
      }
    }
    parsed.hash = "";
    parsed.pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    return parsed.toString().toLowerCase();
  } catch {
    return normalizeSearchText(url);
  }
}

export function sha256Short(value: string, size = 16): string {
  return createHash("sha256").update(value).digest("hex").slice(0, size);
}

const telegramMirrorStopWords = new Set([
  "есть",
  "работа",
  "ретуш",
  "ретушь",
  "ретушер",
  "ретушера",
  "ретушеры",
  "который",
  "которая",
  "нужно",
  "нужна",
  "нужен",
  "ищу",
  "ищем",
  "требуется",
  "задачи",
  "задача",
  "требования",
  "условия",
  "оплата",
  "срок",
  "сроки",
  "пожалуйста",
  "примерами",
  "примеры",
  "работ",
  "работы",
  "материал",
  "быстро",
  "опыт",
  "важно",
  "писать",
  "личку",
  "вакансия",
  "удаленка",
  "фотограф",
  "фотографии",
  "обработка",
  "дальнейшем",
  "отклика"
]);

const telegramMirrorTopicTerms = [
  "fashion",
  "лукбук",
  "лукбуки",
  "каталог",
  "каталоги",
  "кожа",
  "кожи",
  "одежд",
  "портрет",
  "студийн",
  "предмет",
  "интерьер",
  "архив",
  "цветокоррекц",
  "фон",
  "волос",
  "свадеб",
  "семейн",
  "товар",
  "карточк",
  "блик"
];

function telegramTopicTokens(normalizedText: string): string[] {
  return telegramMirrorTopicTerms.filter((term) => normalizedText.includes(term));
}

function telegramContactMirrorKey(rawBody: string, normalizedText: string): string | undefined {
  const handles = [...rawBody.matchAll(/@[a-z0-9_]{4,}/gi)]
    .map((match) => match[0].toLowerCase())
    .sort();

  if (handles.length === 0) {
    return undefined;
  }

  const uniqueHandles = [...new Set(handles)];
  const numbers = [...new Set([...normalizedText.matchAll(/\b\d{1,4}\b/g)].map((match) => match[0]))].slice(0, 8);
  const topics = telegramTopicTokens(normalizedText);

  if (numbers.length >= 2 && topics.length > 0) {
    return `telegram-contact:${sha256Short(uniqueHandles.join(" "), 10)}:${sha256Short([...numbers, ...topics].join(" "), 24)}`;
  }

  const words = [
    ...new Set(
      normalizedText
        .split(/\s+/)
        .map((word) => word.replace(/[^\p{L}\p{N}_-]/gu, ""))
        .filter((word) => word.length >= 5 && !telegramMirrorStopWords.has(word) && !/^\d+$/.test(word))
    )
  ]
    .sort()
    .slice(0, 20);

  if (numbers.length === 0 && words.length < 8) {
    return undefined;
  }

  return `telegram-contact:${sha256Short(uniqueHandles.join(" "), 10)}:${sha256Short([...numbers, ...words].join(" "), 24)}`;
}

function trimToTelegramRetouchIntent(text: string): string {
  const match = text.match(
    /(?:^|\s)(?:ищу|ищем|нужен|нужна|нужны|требуется|требуются)\s+(?:[\p{L}\p{N}_-]+\s+){0,6}ретуш[\p{L}\p{N}_-]*/u
  );

  if (match?.index !== undefined) {
    return text.slice(match.index).trim();
  }

  return text;
}

export function createDedupeKey(raw: RawLead): string {
  const canonicalUrl = canonicalizeUrl(raw.url);

  if (raw.sourceId === "telegram-public-watchlist") {
    if (canonicalUrl) {
      try {
        const hostname = new URL(canonicalUrl).hostname;
        if (!hostname.endsWith("t.me")) {
          return `url:${canonicalUrl}`;
        }
      } catch {
        // Fall back to text dedupe below for non-URL values.
      }
    }

    let text = normalizeSearchText(raw.body.replace(/@\w+/g, ""))
      .replace(/(^|\s)(бот|кучей|заказов|обязательно|прочти|контакты|требуется|kwork|кворк|с)(?=\s|$)/g, " ")
      .replace(/(^|\s)(категория|раздел|проект|автор)(?=\s|$)/g, " ")
      .replace(/(^|\s)\d{5,}(?=\s|$)/g, " ")
      .replace(/[.-]/g, " ")
      .replace(/\s+/g, " ");

    text = trimToTelegramRetouchIntent(text);

    for (const anchor of [
      "ищу ретуш",
      "нужен ретуш",
      "нужна глубокая ретуш",
      "фотошоп фотографий",
      "необходимо в фотошоп"
    ]) {
      const index = text.indexOf(anchor);
      if (index >= 0) {
        text = text.slice(index);
        break;
      }
    }

    for (const stop of [" бюджет ", " оплата ", " проект ", " автор ", " kwork бот ", " обработка редактирование "]) {
      const index = text.indexOf(stop);
      if (index > 80) {
        text = text.slice(0, index);
      }
    }

    text = text
      .replace(/^(ищу ретушера)\s+\1(?=\s)/, "$1")
      .replace(/^(фотошоп фотографий)\s+\1(?=\s)/, "$1")
      .replace(/\s+\d+\s*₽.*$/u, " ")
      .replace(/\s+/g, " ")
      .trim();

    const contactMirrorKey = telegramContactMirrorKey(raw.body, text);

    if (contactMirrorKey) {
      return contactMirrorKey;
    }

    text = text.slice(0, 320);

    return `telegram-text:${sha256Short(text, 24)}`;
  }

  if (canonicalUrl) {
    return `url:${canonicalUrl}`;
  }

  if (raw.externalId) {
    return `external:${raw.sourceId}:${raw.externalId}`;
  }

  const text = normalizeSearchText(`${raw.title} ${raw.body}`).slice(0, 800);
  return `text:${sha256Short(text, 24)}`;
}

export function createLeadId(dedupeKey: string): string {
  return `lead_${sha256Short(dedupeKey, 12)}`;
}
