import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { scoreLead } from "../core/scoring.js";
import {
  configuredFeedEnvList,
  fetchConfiguredFeedUrl,
  type FeedConnectorConfig
} from "../connectors/configuredFeedConnector.js";

type FeedPreset = {
  label: string;
  config: FeedConnectorConfig;
};

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

for (const envFile of [resolve(projectRoot, ".env"), resolve(projectRoot, ".env.local")]) {
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
}

const presets: Record<string, FeedPreset> = {
  upwork: {
    label: "Upwork",
    config: {
      source: {
        id: "upwork-photo-jobs",
        title: "Upwork photo jobs",
        kind: "marketplace",
        languages: ["en"],
        enabled: true,
        method: "Configured RSS/Atom/JSON feed",
        notes: "Validation preset for Upwork feed bridge"
      },
      urlsEnv: "UPWORK_FEED_URLS",
      authHeaderEnv: "UPWORK_FEED_AUTH_HEADER",
      sourceName: "upwork",
      metadata: {
        abroadOnly: true
      }
    }
  },
  fiverr: {
    label: "Fiverr Briefs",
    config: {
      source: {
        id: "fiverr-photo-briefs",
        title: "Fiverr photo briefs",
        kind: "marketplace",
        languages: ["en"],
        enabled: true,
        method: "Configured RSS/Atom/JSON feed",
        notes: "Validation preset for Fiverr Briefs feed bridge"
      },
      urlsEnv: "FIVERR_BRIEFS_FEED_URLS",
      authHeaderEnv: "FIVERR_BRIEFS_FEED_AUTH_HEADER",
      sourceName: "fiverr",
      metadata: {
        abroadOnly: true
      }
    }
  },
  custom: {
    label: "Custom retouch feeds",
    config: {
      source: {
        id: "custom-retouch-feeds",
        title: "Custom retouch feeds",
        kind: "watchlist",
        languages: ["ru", "en", "unknown"],
        enabled: true,
        method: "Configured RSS/Atom/JSON feed",
        notes: "Validation preset for custom feed bridge"
      },
      urlsEnv: "CUSTOM_RETOUCH_FEED_URLS",
      authHeaderEnv: "CUSTOM_RETOUCH_FEED_AUTH_HEADER",
      sourceName: "custom-retouch-feed",
      languageHint: "unknown"
    }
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
      "  npm run feed:validate -- --source upwork --url https://example.com/feed.json",
      "  npm run feed:validate -- --source fiverr",
      "  npm run feed:validate -- --source custom --url https://example.com/rss.xml",
      "",
      "Sources: upwork, fiverr, custom",
      "Without --url, the command reads the source env variable from .env/.env.local."
    ].join("\n")
  );
  process.exit(1);
}

async function main() {
  const source = argValue("source") ?? "custom";
  const preset = presets[source];

  if (!preset) {
    printUsage();
  }

  const urls = argValue("url") ? [argValue("url") as string] : configuredFeedEnvList(preset.config.urlsEnv);

  if (urls.length === 0) {
    console.error(`No feed URL configured. Pass --url or set ${preset.config.urlsEnv}.`);
    process.exit(1);
  }

  console.log(`feedValidation source=${preset.config.source.id} label="${preset.label}" urls=${urls.length}`);

  let parsedTotal = 0;
  let relevantTotal = 0;

  for (const [index, url] of urls.entries()) {
    try {
      const result = await fetchConfiguredFeedUrl(url, preset.config, index);
      parsedTotal += result.parsed.length;
      relevantTotal += result.relevant.length;
      console.log(
        `url#${index + 1} ok contentType="${result.contentType || "unknown"}" parsed=${result.parsed.length} relevant=${result.relevant.length}`
      );

      for (const lead of result.relevant.slice(0, 5)) {
        const scored = scoreLead(lead);
        console.log(
          `  ${scored.score} ${lead.postedAt} ${truncate(lead.title, 90)}${lead.url ? ` ${lead.url}` : ""}`
        );
      }
    } catch (error) {
      console.error(`url#${index + 1} error ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.log(`feedValidationTotal parsed=${parsedTotal} relevant=${relevantTotal}`);

  if (parsedTotal === 0) {
    process.exit(2);
  }

  if (relevantTotal === 0) {
    process.exit(3);
  }
}

await main();
