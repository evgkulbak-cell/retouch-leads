import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { projectEnv } from "../config/projectEnv.js";
import type { RawLead, LeadLanguage } from "../types.js";
import type { LeadConnector } from "./types.js";

type ThreadsSearchMode = "KEYWORD" | "TAG";

type ThreadsSearch = {
  q: string;
  mode: ThreadsSearchMode;
  languageHint?: LeadLanguage;
};

type ThreadsMedia = {
  id?: string;
  text?: string;
  media_type?: string;
  permalink?: string;
  timestamp?: string;
  username?: string;
  is_reply?: boolean;
  is_quote_post?: boolean;
  has_replies?: boolean;
};

type ThreadsKeywordResponse = {
  data?: ThreadsMedia[];
  error?: {
    message?: string;
    type?: string;
    code?: number;
  };
};

const defaultSearches: ThreadsSearch[] = [
  { q: "ищу ретушера", mode: "KEYWORD", languageHint: "ru" },
  { q: "нужен ретушер", mode: "KEYWORD", languageHint: "ru" },
  { q: "нужна ретушь", mode: "KEYWORD", languageHint: "ru" },
  { q: "ретушь фото", mode: "KEYWORD", languageHint: "ru" },
  { q: "обработка фото", mode: "KEYWORD", languageHint: "ru" },
  { q: "обработка фотографий", mode: "KEYWORD", languageHint: "ru" },
  { q: "обработать фото", mode: "KEYWORD", languageHint: "ru" },
  { q: "фотошоп фото", mode: "KEYWORD", languageHint: "ru" },
  { q: "цветокоррекция фото", mode: "KEYWORD", languageHint: "ru" },
  { q: "предметная ретушь", mode: "KEYWORD", languageHint: "ru" },
  { q: "ретушь портретов", mode: "KEYWORD", languageHint: "ru" },
  { q: "каталожная ретушь", mode: "KEYWORD", languageHint: "ru" },
  { q: "восстановить фото", mode: "KEYWORD", languageHint: "ru" },
  { q: "убрать фон фото", mode: "KEYWORD", languageHint: "ru" },
  { q: "удалить блик", mode: "KEYWORD", languageHint: "ru" },
  { q: "убрать блики", mode: "KEYWORD", languageHint: "ru" },
  { q: "заменить фон фото", mode: "KEYWORD", languageHint: "ru" },
  { q: "убрать предмет с фото", mode: "KEYWORD", languageHint: "ru" },
  { q: "реставрация фото", mode: "KEYWORD", languageHint: "ru" },
  { q: "обтравка фото", mode: "KEYWORD", languageHint: "ru" },
  { q: "ретушь", mode: "TAG", languageHint: "ru" },
  { q: "ретушер", mode: "TAG", languageHint: "ru" },
  { q: "looking for photo editor", mode: "KEYWORD", languageHint: "en" },
  { q: "need photo editor", mode: "KEYWORD", languageHint: "en" },
  { q: "photo retoucher needed", mode: "KEYWORD", languageHint: "en" },
  { q: "photo retouching job", mode: "KEYWORD", languageHint: "en" },
  { q: "photoshop help paid", mode: "KEYWORD", languageHint: "en" },
  { q: "edit my photo paid", mode: "KEYWORD", languageHint: "en" },
  { q: "product photo retouching", mode: "KEYWORD", languageHint: "en" },
  { q: "portrait retouching", mode: "KEYWORD", languageHint: "en" },
  { q: "skin retouching", mode: "KEYWORD", languageHint: "en" },
  { q: "photo restoration", mode: "KEYWORD", languageHint: "en" },
  { q: "wedding photo editing", mode: "KEYWORD", languageHint: "en" },
  { q: "background removal photo", mode: "KEYWORD", languageHint: "en" },
  { q: "color correction photo", mode: "KEYWORD", languageHint: "en" },
  { q: "ecommerce photo retouch", mode: "KEYWORD", languageHint: "en" },
  { q: "photoediting", mode: "TAG", languageHint: "en" },
  { q: "photoretouching", mode: "TAG", languageHint: "en" },
  { q: "retouching", mode: "TAG", languageHint: "en" },
  { q: "photoshop", mode: "TAG", languageHint: "en" }
];

const projectRoot = process.env.INIT_CWD ?? process.cwd();
const stateFile = resolve(projectRoot, process.env.THREADS_STATE_FILE ?? "data/threads-state.json");
const limit = clampNumber(process.env.THREADS_LIMIT, 1, 100, 25);
const queriesPerCollect = clampNumber(process.env.THREADS_QUERIES_PER_COLLECT, 1, 25, 6);
const lookbackHours = clampNumber(process.env.THREADS_LOOKBACK_HOURS, 1, 24 * 14, 72);
const includeReplies = process.env.THREADS_INCLUDE_REPLIES === "true";
const searchType = process.env.THREADS_SEARCH_TYPE === "TOP" ? "TOP" : "RECENT";
const extraSearches = parseExtraSearches(process.env.THREADS_EXTRA_KEYWORDS);
const searches = [...defaultSearches, ...extraSearches];

function accessToken(): string | undefined {
  return projectEnv("THREADS_ACCESS_TOKEN");
}

function clampNumber(value: string | undefined, min: number, max: number, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, Math.floor(parsed)));
}

function parseExtraSearches(value?: string): ThreadsSearch[] {
  if (!value) {
    return [];
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((q) => ({
      q,
      mode: q.startsWith("#") ? "TAG" : "KEYWORD",
      languageHint: /[а-яё]/i.test(q) ? "ru" : "en"
    }));
}

function readCursor(): number {
  if (!existsSync(stateFile)) {
    return 0;
  }

  try {
    const parsed = JSON.parse(readFileSync(stateFile, "utf8")) as { cursor?: number };
    return typeof parsed.cursor === "number" && Number.isInteger(parsed.cursor) ? parsed.cursor : 0;
  } catch {
    return 0;
  }
}

function writeCursor(cursor: number) {
  mkdirSync(dirname(stateFile), { recursive: true });
  const tmpPath = `${stateFile}.${process.pid}.tmp`;
  writeFileSync(tmpPath, JSON.stringify({ version: 1, cursor, updatedAt: new Date().toISOString() }, null, 2));
  renameSync(tmpPath, stateFile);
}

function rotateSearches(): ThreadsSearch[] {
  const cursor = readCursor();
  const selected = Array.from({ length: Math.min(queriesPerCollect, searches.length) }, (_, offset) => {
    return searches[(cursor + offset) % searches.length];
  });
  writeCursor((cursor + selected.length) % searches.length);
  return selected;
}

function titleFromText(text: string): string {
  const firstLine = text
    .split(/\n+/)
    .map((line) => line.trim())
    .find(Boolean);
  const title = firstLine ?? text.trim();
  return title.length > 120 ? `${title.slice(0, 119).trim()}…` : title || "Threads-заявка";
}

function postedAt(value?: string): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

async function searchThreads(search: ThreadsSearch): Promise<RawLead[]> {
  const token = accessToken();

  if (!token) {
    return [];
  }

  const params = new URLSearchParams({
    q: search.mode === "TAG" ? search.q.replace(/^#/, "") : search.q,
    search_type: searchType,
    search_mode: search.mode,
    limit: String(limit),
    since: String(Math.floor((Date.now() - lookbackHours * 60 * 60 * 1000) / 1000)),
    fields: "id,text,media_type,permalink,timestamp,username,has_replies,is_quote_post,is_reply",
    access_token: token
  });

  const response = await fetch(`https://graph.threads.net/v1.0/keyword_search?${params.toString()}`, {
    signal: AbortSignal.timeout(20_000),
    headers: {
      "User-Agent": "retouch-leads/0.1"
    }
  });
  const payload = (await response.json()) as ThreadsKeywordResponse;

  if (!response.ok || payload.error) {
    throw new Error(`Threads API ${response.status}: ${payload.error?.message ?? "keyword_search_failed"}`);
  }

  return (payload.data ?? [])
    .filter((media) => media.id && media.text && media.permalink)
    .filter((media) => includeReplies || !media.is_reply)
    .map((media) => {
      const date = postedAt(media.timestamp);

      return {
        sourceId: "threads-keyword-search",
        externalId: media.id!,
        title: titleFromText(media.text!),
        body: media.text!,
        url: media.permalink!,
        author: media.username ? `@${media.username}` : undefined,
        postedAt: date.postedAt,
        languageHint: search.languageHint,
        metadata: {
          source: "threads",
          postedAtKnown: date.known,
          query: search.q,
          searchMode: search.mode,
          searchType,
          mediaType: media.media_type ?? null,
          hasReplies: media.has_replies ?? null,
          isQuotePost: media.is_quote_post ?? null,
          isReply: media.is_reply ?? null
        }
      };
    });
}

export const threadsKeywordConnector: LeadConnector = {
  source: {
    id: "threads-keyword-search",
    title: "Threads keyword search",
    kind: "official_api",
    languages: ["ru", "en"],
    enabled: true,
    method: "Official Threads API /keyword_search по ротационному списку ключей",
    notes:
      "Требует THREADS_ACCESS_TOKEN с threads_basic и threads_keyword_search. По умолчанию проверяет 6 ключей за цикл, чтобы оставаться ниже лимита Meta."
  },
  configuration() {
    return accessToken()
      ? {
          status: "ready",
          message: "THREADS_ACCESS_TOKEN configured",
          requiredEnv: ["THREADS_ACCESS_TOKEN"]
        }
      : {
          status: "waiting",
          message: "Set THREADS_ACCESS_TOKEN with threads_basic and threads_keyword_search",
          requiredEnv: ["THREADS_ACCESS_TOKEN"]
        };
  },
  async collect() {
    if (!accessToken()) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const search of rotateSearches()) {
      for (const lead of await searchThreads(search)) {
        leads.set(lead.externalId, lead);
      }
    }

    return [...leads.values()];
  }
};
