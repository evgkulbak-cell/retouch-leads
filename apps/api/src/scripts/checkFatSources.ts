import { scoreLead } from "../core/scoring.js";
import { activeConnectors } from "../connectors/registry.js";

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

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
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

function truncate(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1).trim()}...` : value;
}

async function main() {
  const collectReady = !hasFlag("config-only");
  const strictReady = hasFlag("strict-ready");
  const requireRelevant = hasFlag("require-relevant");
  const sourceFilter = resolveFatSourceFilter(argValue("source"));
  let ready = 0;
  let missing = 0;
  let relevant = 0;
  let errors = 0;

  console.log(
    `fatSourceCheck mode=${collectReady ? "collect-ready" : "config-only"}${sourceFilter ? ` source=${sourceFilter}` : ""}`
  );

  for (const connector of activeConnectors
    .filter((item) => fatSourceIds.has(item.source.id))
    .filter((item) => !sourceFilter || item.source.id === sourceFilter)) {
    const configuration = connector.configuration?.();
    const status = configuration?.status ?? "ready";
    const required = configuration?.requiredEnv?.join(",") || "none";

    if (status === "waiting") {
      missing += 1;
      console.log(`MISSING ${connector.source.id} required=${required} message="${configuration?.message ?? "waiting"}"`);
      continue;
    }

    ready += 1;

    if (!collectReady) {
      console.log(`READY ${connector.source.id} required=${required} message="${configuration?.message ?? "configured"}"`);
      continue;
    }

    try {
      const leads = await connector.collect();
      relevant += leads.length;
      console.log(`READY ${connector.source.id} collected=${leads.length} message="${configuration?.message ?? "configured"}"`);

      for (const lead of leads.slice(0, 3)) {
        const scored = scoreLead(lead);
        console.log(`  ${scored.score} ${lead.postedAt} ${truncate(lead.title, 90)}${lead.url ? ` ${lead.url}` : ""}`);
      }
    } catch (error) {
      errors += 1;
      console.log(`ERROR ${connector.source.id} ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.log(`fatSourceCheckTotal ready=${ready} missing=${missing} relevant=${relevant} errors=${errors}`);

  if (errors > 0 || (strictReady && missing > 0) || (requireRelevant && ready > 0 && relevant === 0)) {
    process.exit(errors > 0 ? 2 : 3);
  }
}

await main();
