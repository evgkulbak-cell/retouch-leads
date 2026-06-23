#!/usr/bin/env tsx
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { buildAutoPostPreview } from "../apps/api/src/core/autopost.js";
import type { Lead } from "../apps/api/src/types.js";

const projectRoot = resolve(import.meta.dirname, "..");

for (const file of [".env", ".env.local"]) {
  const path = resolve(projectRoot, file);

  if (existsSync(path)) {
    process.loadEnvFile(path);
  }
}

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const direct = process.argv.find((arg) => arg.startsWith(prefix));

  if (direct) {
    return direct.slice(prefix.length).trim() || undefined;
  }

  const index = process.argv.indexOf(`--${name}`);
  const next = index >= 0 ? process.argv[index + 1] : undefined;
  return next && !next.startsWith("--") ? next.trim() || undefined : undefined;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function numberArg(name: string, fallback: number, min: number, max: number): number {
  const value = Number(argValue(name) ?? fallback);

  if (!Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(Math.min(value, max), min);
}

function ensureInsideProject(path: string, label: string): string {
  const absolutePath = isAbsolute(path) ? resolve(path) : resolve(projectRoot, path);
  const projectRelativePath = relative(projectRoot, absolutePath);

  if (
    projectRelativePath === "" ||
    projectRelativePath === ".." ||
    projectRelativePath.startsWith(`..${sep}`) ||
    isAbsolute(projectRelativePath)
  ) {
    throw new Error(`${label} must be inside the project directory`);
  }

  return absolutePath;
}

function truncate(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1).trim()}...` : value;
}

function readLeads(filePath: string): Lead[] {
  const payload = JSON.parse(readFileSync(filePath, "utf8"));
  return Array.isArray(payload.leads) ? payload.leads : [];
}

function nowMsArg(): number | undefined {
  const value = argValue("now");

  if (!value) {
    return undefined;
  }

  const parsed = Date.parse(value);

  if (!Number.isFinite(parsed)) {
    throw new Error("--now must be a parseable date");
  }

  return parsed;
}

const limit = numberArg("limit", 20, 1, 100);
const minScore = numberArg("min-score", Number(process.env.BOT_AUTO_POST_MIN_SCORE ?? 35), 0, 100);
const maxAgeHours = numberArg("max-age-hours", Number(process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1, 24 * 365);
const includeUnknownDates = hasFlag("include-unknown-dates") || process.env.BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES === "true";
const includeDemo = hasFlag("include-demo") || process.env.BOT_INCLUDE_DEMO === "true";
const sourceId = argValue("source");
const json = hasFlag("json");
const details = hasFlag("details");
const leadStoreFile = ensureInsideProject(
  argValue("lead-store-file") ?? process.env.LEAD_STORE_FILE ?? "data/leads.json",
  "lead store file"
);
const excludeSourceIds = (process.env.BOT_AUTO_POST_EXCLUDE_SOURCE_IDS ?? "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const payload = buildAutoPostPreview(readLeads(leadStoreFile), {
  minScore,
  maxAgeHours,
  includeUnknownDates,
  includeDemo,
  limit,
  sourceId,
  nowMs: nowMsArg(),
  excludedSourceIds: new Set(excludeSourceIds)
});

if (json) {
  console.log(JSON.stringify(payload, null, 2));
  process.exit(0);
}

console.log("Pilot preview");
console.log("Mode: local data file");
console.log(`Lead store: ${relative(projectRoot, leadStoreFile).split(sep).join("/")}`);
console.log(
  `Filters: status=new minScore=${minScore} maxAgeHours=${maxAgeHours} includeUnknownDates=${includeUnknownDates} includeDemo=${includeDemo}${sourceId ? ` source=${sourceId}` : ""}${excludeSourceIds.length ? ` excluded=${excludeSourceIds.length}` : ""}`
);
console.log(`Fresh qualified: ${payload.total}; showing: ${payload.items.length}`);

const counts = Object.entries(payload.sourceCounts)
  .sort((a, b) => Number(b[1]) - Number(a[1]) || a[0].localeCompare(b[0]))
  .slice(0, 10);

if (counts.length > 0) {
  console.log("Top sources:");
  for (const [source, count] of counts) {
    console.log(`  ${source}: ${count}`);
  }
}

if (payload.items.length === 0) {
  console.log("No leads matched current filters.");
  process.exit(0);
}

console.log("Items:");
for (const [index, lead] of payload.items.entries()) {
  const announced = lead.announcedAt ? " announced" : "";
  const reserved = lead.announcementReservedUntil && Date.parse(lead.announcementReservedUntil) > Date.now() ? " reserved" : "";
  console.log(
    [
      `${index + 1}. [${lead.score}] ${lead.sourceId}${announced}${reserved}`,
      `   ${lead.postedAt} ${truncate(lead.title, 120)}`,
      lead.url ? `   ${lead.url}` : undefined,
      details && lead.scoreReasons?.length ? `   reasons: ${lead.scoreReasons.join(" | ")}` : undefined,
      details && lead.body ? `   body: ${truncate(lead.body.replace(/\s+/g, " "), 360)}` : undefined
    ]
      .filter(Boolean)
      .join("\n")
  );
}
