import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { LeadLanguage, RawLead, SourceDescriptor } from "../types.js";
import { scoreLead } from "../core/scoring.js";
import { projectEnv, projectEnvList } from "../config/projectEnv.js";
import { htmlToText } from "./html.js";
import { parseRssItems, type RssItem } from "./rss.js";
import type { LeadConnector } from "./types.js";

export type FeedConnectorConfig = {
  source: SourceDescriptor;
  urlsEnv: string;
  authHeaderEnv?: string;
  sourceName: string;
  maxItemsPerFeed?: number;
  languageHint?: LeadLanguage;
  metadata?: Record<string, string | number | boolean | null>;
};

type FeedObject = Record<string, unknown>;

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const titleKeys = ["title", "name", "subject", "headline", "jobTitle"];
const bodyKeys = ["body", "description", "summary", "content", "text", "message", "details"];
const linkKeys = ["url", "link", "href", "webUrl", "jobUrl", "applyUrl"];
const dateKeys = ["postedAt", "pubDate", "publishedAt", "published", "createdAt", "datePosted", "updatedAt"];
const budgetKeys = ["budget", "price", "rate", "pay", "compensation"];

export function configuredFeedEnvList(name: string): string[] {
  return projectEnvList(name);
}

export function configuredFeedAuthHeader(name?: string): Record<string, string> {
  if (!name) {
    return {};
  }

  const raw = projectEnv(name);

  if (!raw) {
    return {};
  }

  const separator = raw.indexOf(":");

  if (separator === -1) {
    return { Authorization: raw };
  }

  const headerName = raw.slice(0, separator).trim();
  const headerValue = raw.slice(separator + 1).trim();
  return headerName && headerValue ? { [headerName]: headerValue } : {};
}

function stringValue(value: unknown): string | undefined {
  if (typeof value === "string") {
    return htmlToText(value).trim() || undefined;
  }

  if (typeof value === "number") {
    return String(value);
  }

  return undefined;
}

function firstString(object: FeedObject, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = stringValue(object[key]);

    if (value) {
      return value;
    }
  }

  return undefined;
}

function normalizeDate(value: string | undefined): { postedAt: string; known: boolean } {
  if (value) {
    const date = new Date(value);

    if (!Number.isNaN(date.getTime())) {
      return { postedAt: date.toISOString(), known: true };
    }
  }

  return { postedAt: new Date().toISOString(), known: false };
}

function externalIdFromItem(item: Pick<RawLead, "url" | "title" | "postedAt"> & { guid?: string }, fallback: string): string {
  return item.guid ?? item.url ?? `${item.title}:${item.postedAt}:${fallback}`;
}

function rawFromRssItem(item: RssItem, config: FeedConnectorConfig, fallback: string): RawLead {
  const date = normalizeDate(item.pubDate);
  const title = item.title.trim();
  const body = item.description?.trim() || title;

  return {
    sourceId: config.source.id,
    externalId: externalIdFromItem({ title, url: item.link, postedAt: date.postedAt, guid: item.guid }, fallback),
    title,
    body,
    url: item.link,
    postedAt: date.postedAt,
    languageHint: config.languageHint ?? "en",
    metadata: {
      source: config.sourceName,
      postedAtKnown: date.known,
      ...(config.metadata ?? {})
    }
  };
}

function rawFromObject(item: FeedObject, config: FeedConnectorConfig, fallback: string): RawLead | undefined {
  const title = firstString(item, titleKeys);

  if (!title) {
    return undefined;
  }

  const body = firstString(item, bodyKeys) ?? title;
  const url = firstString(item, linkKeys);
  const date = normalizeDate(firstString(item, dateKeys));
  const budget = firstString(item, budgetKeys);
  const externalId = firstString(item, ["id", "guid", "externalId", "uid"]) ?? url ?? `${title}:${date.postedAt}:${fallback}`;

  return {
    sourceId: config.source.id,
    externalId,
    title,
    body,
    url,
    budget,
    postedAt: date.postedAt,
    languageHint: config.languageHint ?? "en",
    metadata: {
      source: config.sourceName,
      postedAtKnown: date.known,
      ...(config.metadata ?? {})
    }
  };
}

function directArrayFromJson(payload: unknown): FeedObject[] {
  if (Array.isArray(payload)) {
    return payload.filter((item): item is FeedObject => Boolean(item) && typeof item === "object" && !Array.isArray(item));
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return [];
  }

  const object = payload as FeedObject;
  const candidates = [object.items, object.jobs, object.leads, object.posts, object.results, object.data];

  for (const candidate of candidates) {
    const array = directArrayFromJson(candidate);

    if (array.length > 0) {
      return array;
    }
  }

  return [];
}

export function parseConfiguredFeedPayload(
  body: string,
  contentType: string,
  config: FeedConnectorConfig,
  feedIndex: number
): RawLead[] {
  const trimmed = body.trim();

  if (!trimmed) {
    return [];
  }

  if (contentType.includes("json") || trimmed.startsWith("{") || trimmed.startsWith("[")) {
    const payload = JSON.parse(trimmed) as unknown;
    return directArrayFromJson(payload)
      .map((item, index) => rawFromObject(item, config, `${feedIndex}:${index}`))
      .filter((item): item is RawLead => Boolean(item));
  }

  return parseRssItems(trimmed).map((item, index) => rawFromRssItem(item, config, `${feedIndex}:${index}`));
}

export function keepRelevantConfiguredFeedLeads(leads: RawLead[], minScore = 35): RawLead[] {
  return leads.filter((lead) => scoreLead(lead).score >= 35);
}

function localFeedContentType(filePath: string): string {
  const extension = extname(filePath).toLowerCase();

  if (extension === ".json") {
    return "application/json";
  }

  if (extension === ".rss" || extension === ".xml" || extension === ".atom") {
    return "application/rss+xml";
  }

  return "";
}

function isInsideProject(filePath: string): boolean {
  const offset = relative(projectRoot, filePath);
  return offset === "" || (!offset.startsWith("..") && !isAbsolute(offset));
}

function localFeedPath(input: string): string | undefined {
  const trimmed = input.trim();

  if (/^https?:\/\//i.test(trimmed)) {
    return undefined;
  }

  let filePath: string;

  if (/^file:\/\//i.test(trimmed)) {
    filePath = resolve(fileURLToPath(trimmed));
  } else {
    if (/^[a-z][a-z\d+.-]*:/i.test(trimmed)) {
      throw new Error(`Unsupported feed URL scheme: ${trimmed.split(":")[0]}`);
    }

    filePath = resolve(projectRoot, trimmed);
  }

  if (!isInsideProject(filePath)) {
    throw new Error("Local feed files must be inside the project directory");
  }

  if (!existsSync(filePath)) {
    throw new Error(`Local feed file not found: ${relative(projectRoot, filePath) || "."}`);
  }

  return filePath;
}

export async function fetchConfiguredFeedUrl(
  url: string,
  config: FeedConnectorConfig,
  feedIndex: number
): Promise<{
  contentType: string;
  parsed: RawLead[];
  relevant: RawLead[];
}> {
  const filePath = localFeedPath(url);

  if (filePath) {
    const contentType = localFeedContentType(filePath);
    const parsed = parseConfiguredFeedPayload(readFileSync(filePath, "utf8"), contentType, config, feedIndex).slice(
      0,
      config.maxItemsPerFeed ?? 50
    );

    return {
      contentType,
      parsed,
      relevant: keepRelevantConfiguredFeedLeads(parsed)
    };
  }

  const response = await fetch(url, {
    headers: {
      Accept: "application/rss+xml, application/atom+xml, application/json;q=0.9, text/xml;q=0.8, */*;q=0.5",
      "User-Agent": "retouch-leads/0.1",
      ...configuredFeedAuthHeader(config.authHeaderEnv)
    }
  });

  if (!response.ok) {
    throw new Error(`${config.source.title} feed ${response.status}`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  const parsed = parseConfiguredFeedPayload(await response.text(), contentType, config, feedIndex).slice(
    0,
    config.maxItemsPerFeed ?? 50
  );

  return {
    contentType,
    parsed,
    relevant: keepRelevantConfiguredFeedLeads(parsed)
  };
}

export function createConfiguredFeedConnector(config: FeedConnectorConfig): LeadConnector {
  return {
    source: config.source,
    configuration() {
      const urls = configuredFeedEnvList(config.urlsEnv);

      return urls.length > 0
        ? {
            status: "ready",
            message: `${urls.length} feed URL configured`,
            requiredEnv: [config.urlsEnv]
          }
        : {
            status: "waiting",
            message: `Set ${config.urlsEnv} to enable this feed bridge`,
            requiredEnv: [config.urlsEnv]
          };
    },
    async collect() {
      const urls = configuredFeedEnvList(config.urlsEnv);

      if (urls.length === 0) {
        return [];
      }

      const byExternalId = new Map<string, RawLead>();

      for (const [feedIndex, url] of urls.entries()) {
        const { relevant } = await fetchConfiguredFeedUrl(url, config, feedIndex);

        for (const lead of relevant) {
          byExternalId.set(lead.externalId, lead);
        }
      }

      return [...byExternalId.values()];
    }
  };
}
