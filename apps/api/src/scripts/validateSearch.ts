import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { scoreLead } from "../core/scoring.js";
import { braveSearchConnector } from "../connectors/braveSearchConnector.js";
import { firecrawlSearchConnector } from "../connectors/firecrawlSearchConnector.js";
import type { LeadConnector } from "../connectors/types.js";

type SearchPreset = {
  label: string;
  connector: LeadConnector;
  queriesEnv: string;
  keyEnv: string;
};

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

for (const envFile of [resolve(projectRoot, ".env"), resolve(projectRoot, ".env.local")]) {
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
}

const presets: Record<string, SearchPreset> = {
  brave: {
    label: "Brave Search",
    connector: braveSearchConnector,
    queriesEnv: "BRAVE_SEARCH_QUERIES",
    keyEnv: "BRAVE_SEARCH_API_KEY"
  },
  firecrawl: {
    label: "Firecrawl Search",
    connector: firecrawlSearchConnector,
    queriesEnv: "FIRECRAWL_SEARCH_QUERIES",
    keyEnv: "FIRECRAWL_API_KEY"
  }
};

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

function truncate(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1).trim()}…` : value;
}

function printUsage(): never {
  console.error(
    [
      "Usage:",
      "  npm run search:validate -- --source brave",
      "  npm run search:validate -- --source firecrawl",
      "  npm run search:validate -- --source brave --query '\"photo retoucher\" freelance job'",
      "",
      "Sources: brave, firecrawl",
      "Keys and default queries are read from .env/.env.local.",
      "Exit codes: 0 relevant results found, 1 config/usage error, 3 no relevant results after filtering."
    ].join("\n")
  );
  process.exit(1);
}

async function main() {
  const source = argValue("source") ?? "brave";
  const preset = presets[source];

  if (!preset) {
    printUsage();
  }

  if (argValue("query")) {
    process.env[preset.queriesEnv] = argValue("query");
  }

  if (!process.env[preset.keyEnv]?.trim()) {
    console.error(`No API key configured. Set ${preset.keyEnv} in .env/.env.local.`);
    process.exit(1);
  }

  const configuration = preset.connector.configuration?.();
  console.log(
    `searchValidation source=${preset.connector.source.id} label="${preset.label}" configuration=${configuration?.status ?? "unknown"}`
  );

  const leads = await preset.connector.collect();
  console.log(`searchValidationTotal relevant=${leads.length}`);

  for (const lead of leads.slice(0, 10)) {
    const scored = scoreLead(lead);
    console.log(`  ${scored.score} ${lead.postedAt} ${truncate(lead.title, 90)}${lead.url ? ` ${lead.url}` : ""}`);
  }

  if (leads.length === 0) {
    process.exit(3);
  }
}

await main();
