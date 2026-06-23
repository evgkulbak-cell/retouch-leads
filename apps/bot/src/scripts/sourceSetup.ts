import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchSources } from "../api.js";
import { formatWaitingSourcesSetupMessage } from "../format.js";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const fatSourceIds = new Set([
  "brave-search-retouch-jobs",
  "firecrawl-search-retouch-jobs",
  "custom-retouch-feeds",
  "upwork-photo-jobs",
  "fiverr-photo-briefs",
  "threads-keyword-search",
  "adzuna-photo-jobs",
  "jooble-photo-jobs",
  "superjob-retoucher-jobs"
]);
const fatSourceAliases = new Map([
  ["brave", "brave-search-retouch-jobs"],
  ["brave-search", "brave-search-retouch-jobs"],
  ["firecrawl", "firecrawl-search-retouch-jobs"],
  ["firecrawl-search", "firecrawl-search-retouch-jobs"],
  ["custom", "custom-retouch-feeds"],
  ["feeds", "custom-retouch-feeds"],
  ["upwork", "upwork-photo-jobs"],
  ["fiverr", "fiverr-photo-briefs"],
  ["threads", "threads-keyword-search"],
  ["adzuna", "adzuna-photo-jobs"],
  ["jooble", "jooble-photo-jobs"],
  ["superjob", "superjob-retoucher-jobs"]
]);

for (const envFile of [resolve(projectRoot, ".env"), resolve(projectRoot, ".env.local")]) {
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
}

function telegramHtmlToPlainText(value: string): string {
  return value
    .replace(/<code>(.*?)<\/code>/g, "`$1`")
    .replace(/<b>(.*?)<\/b>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const direct = process.argv.find((arg) => arg.startsWith(prefix));

  if (direct) {
    return direct.slice(prefix.length).trim() || undefined;
  }

  const index = process.argv.indexOf(`--${name}`);
  const next = index >= 0 ? process.argv[index + 1] : undefined;
  if (next && !next.startsWith("--")) {
    return next.trim() || undefined;
  }

  return process.argv.slice(2).find((arg) => !arg.startsWith("--"))?.trim() || undefined;
}

function resolveFatSourceFilter(value: string | undefined): string | undefined {
  const normalized = value?.trim().toLowerCase();

  if (!normalized || normalized === "all") {
    return undefined;
  }

  const sourceId = fatSourceAliases.get(normalized) ?? (fatSourceIds.has(normalized) ? normalized : undefined);

  if (!sourceId) {
    console.error(
      "Unknown fat source. Use one of: all, brave, firecrawl, upwork, fiverr, custom, threads, adzuna, jooble, superjob."
    );
    process.exit(1);
  }

  return sourceId;
}

try {
  const sources = await fetchSources();
  console.log(telegramHtmlToPlainText(formatWaitingSourcesSetupMessage(sources, resolveFatSourceFilter(argValue("source")))));
} catch (error) {
  console.error(`Failed to fetch source setup checklist: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
