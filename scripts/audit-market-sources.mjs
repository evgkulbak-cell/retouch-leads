import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");

function readText(relativePath) {
  return readFileSync(resolve(projectRoot, relativePath), "utf8");
}

function sourceListFromConst(relativePath, constName) {
  const text = readText(relativePath);
  const match = text.match(new RegExp(`const ${constName} = \\[([\\s\\S]*?)\\]`));

  if (!match) {
    throw new Error(`Cannot find ${constName} in ${relativePath}`);
  }

  return [...match[1].matchAll(/"([^"]+)"/g)].map((item) => item[1]);
}

function sourceListFromEnvFile(relativePath) {
  const text = readText(relativePath);
  const line = text.split(/\r?\n/).find((item) => item.startsWith("BOT_AUTO_POST_MARKET_SOURCE_IDS="));

  if (!line) {
    throw new Error(`Cannot find BOT_AUTO_POST_MARKET_SOURCE_IDS in ${relativePath}`);
  }

  return line
    .slice("BOT_AUTO_POST_MARKET_SOURCE_IDS=".length)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function sorted(items) {
  return [...items].sort();
}

function difference(left, right) {
  const rightSet = new Set(right);
  return sorted(left.filter((item) => !rightSet.has(item)));
}

function duplicateItems(items) {
  const seen = new Set();
  const duplicates = new Set();

  for (const item of items) {
    if (seen.has(item)) {
      duplicates.add(item);
    }

    seen.add(item);
  }

  return sorted([...duplicates]);
}

function assertSame(label, expected, actual) {
  const missing = difference(expected, actual);
  const extra = difference(actual, expected);

  if (missing.length || extra.length) {
    throw new Error(
      [
        `${label} does not match apps/bot defaultMarketSourceIds`,
        missing.length ? `missing: ${missing.join(", ")}` : undefined,
        extra.length ? `extra: ${extra.join(", ")}` : undefined
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
}

const botMarketSources = sourceListFromConst("apps/bot/src/index.ts", "defaultMarketSourceIds");
const runnerMarketSources = sourceListFromConst("scripts/run-bot-stack.mjs", "defaultMarketSourceIds");
const envExampleMarketSources = sourceListFromEnvFile(".env.example");
const localEnvMarketSources = existsSync(resolve(projectRoot, ".env")) ? sourceListFromEnvFile(".env") : [];

const duplicates = {
  bot: duplicateItems(botMarketSources),
  runner: duplicateItems(runnerMarketSources),
  envExample: duplicateItems(envExampleMarketSources),
  ...(localEnvMarketSources.length > 0 ? { env: duplicateItems(localEnvMarketSources) } : {})
};
const duplicateMessages = Object.entries(duplicates)
  .filter(([, items]) => items.length > 0)
  .map(([name, items]) => `${name}: ${items.join(", ")}`);

if (duplicateMessages.length > 0) {
  throw new Error(`Duplicate market source ids:\n${duplicateMessages.join("\n")}`);
}

assertSame("scripts/run-bot-stack.mjs defaultMarketSourceIds", botMarketSources, runnerMarketSources);
assertSame(".env.example BOT_AUTO_POST_MARKET_SOURCE_IDS", botMarketSources, envExampleMarketSources);
if (localEnvMarketSources.length > 0) {
  assertSame(".env BOT_AUTO_POST_MARKET_SOURCE_IDS", botMarketSources, localEnvMarketSources);
}

console.log(
  `market source audit ok: ${botMarketSources.length} sources${localEnvMarketSources.length > 0 ? " (.env checked)" : ""}`
);
