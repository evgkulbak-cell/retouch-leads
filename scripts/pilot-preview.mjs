#!/usr/bin/env node
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const projectRoot = resolve(import.meta.dirname, "..");
const localPreviewBin = resolve(projectRoot, "node_modules/.bin/tsx");
const localPreviewScript = resolve(projectRoot, "scripts/pilot-preview-local.ts");

if (process.argv.includes("--local")) {
  const args = process.argv.slice(2).filter((arg) => arg !== "--local");
  const result = spawnSync(localPreviewBin, [localPreviewScript, ...args], {
    cwd: projectRoot,
    stdio: "inherit",
    shell: false
  });

  process.exit(result.status ?? 1);
}

for (const file of [".env", ".env.local"]) {
  const path = resolve(projectRoot, file);

  if (existsSync(path)) {
    process.loadEnvFile(path);
  }
}

function argValue(name) {
  const prefix = `--${name}=`;
  const direct = process.argv.find((arg) => arg.startsWith(prefix));

  if (direct) {
    return direct.slice(prefix.length).trim() || undefined;
  }

  const index = process.argv.indexOf(`--${name}`);
  const next = index >= 0 ? process.argv[index + 1] : undefined;
  return next && !next.startsWith("--") ? next.trim() || undefined : undefined;
}

function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

function numberArg(name, fallback, min, max) {
  const value = Number(argValue(name) ?? fallback);

  if (!Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(Math.min(value, max), min);
}

function truncate(value, limit) {
  return value.length > limit ? `${value.slice(0, limit - 1).trim()}…` : value;
}

function sourceCounts(leads) {
  const counts = new Map();

  for (const lead of leads) {
    counts.set(lead.sourceId, (counts.get(lead.sourceId) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10);
}

async function request(path) {
  const apiUrl = process.env.API_URL ?? `http://localhost:${process.env.API_PORT ?? "4310"}`;
  const response = await fetch(`${apiUrl}${path}`);

  if (!response.ok) {
    throw new Error(`API ${response.status}: ${await response.text()}`);
  }

  return response.json();
}

const limit = numberArg("limit", 20, 1, 100);
const minScore = numberArg("min-score", Number(process.env.BOT_AUTO_POST_MIN_SCORE ?? 35), 0, 100);
const maxAgeHours = numberArg("max-age-hours", Number(process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1, 24 * 365);
const includeUnknownDates = hasFlag("include-unknown-dates") || process.env.BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES === "true";
const includeDemo = hasFlag("include-demo") || process.env.BOT_INCLUDE_DEMO === "true";
const sourceId = argValue("source");
const json = hasFlag("json");
const details = hasFlag("details");
const excludeSourceIds = (process.env.BOT_AUTO_POST_EXCLUDE_SOURCE_IDS ?? "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

const params = new URLSearchParams({
  minScore: String(minScore),
  maxAgeHours: String(maxAgeHours),
  includeUnknownDates: String(includeUnknownDates),
  includeDemo: String(includeDemo),
  limit: String(limit)
});

if (sourceId) {
  params.set("sourceId", sourceId);
}

if (excludeSourceIds.length > 0) {
  params.set("excludeSourceIds", excludeSourceIds.join(","));
}

const payload = await request(`/admin/autopost/preview?${params.toString()}`);
const leads = payload.items;

if (json) {
  console.log(JSON.stringify(payload, null, 2));
  process.exit(0);
}

console.log("Pilot preview");
console.log(`Filters: status=new minScore=${minScore} maxAgeHours=${maxAgeHours} includeUnknownDates=${includeUnknownDates} includeDemo=${includeDemo}${sourceId ? ` source=${sourceId}` : ""}${excludeSourceIds.length ? ` excluded=${excludeSourceIds.length}` : ""}`);
console.log(`Fresh qualified: ${payload.total}; showing: ${leads.length}`);

const counts = payload.sourceCounts
  ? Object.entries(payload.sourceCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10)
  : sourceCounts(leads);

if (counts.length > 0) {
  console.log("Top sources:");
  for (const [source, count] of counts) {
    console.log(`  ${source}: ${count}`);
  }
}

if (leads.length === 0) {
  console.log("No leads matched current filters.");
  process.exit(0);
}

console.log("Items:");
for (const [index, lead] of leads.entries()) {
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
