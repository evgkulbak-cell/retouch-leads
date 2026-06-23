import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeEmailIngestPayload, type EmailIngestPayload } from "../core/emailIngest.js";
import { buildIngestValidation } from "../core/ingestValidation.js";
import { normalizeWebhookIngestPayload, type WebhookIngestPayload } from "../core/webhookIngest.js";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const inheritedEnv = { ...process.env };

for (const envFile of [resolve(projectRoot, ".env"), resolve(projectRoot, ".env.local")]) {
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
}

Object.assign(process.env, inheritedEnv);

type IngestType = "webhook" | "email";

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

function truncate(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1).trim()}…` : value;
}

function printUsage(): never {
  console.error(
    [
      "Usage:",
      "  npm run ingest:validate -- --type webhook --file payload.json",
      "  npm run ingest:validate -- --type email --file email-payload.json",
      "  npm run ingest:validate -- --sample webhook",
      "  npm run ingest:validate -- --sample email --strict",
      "",
      "This validates and scores payloads locally. It does not call the API, write leads, or send Telegram messages.",
      "--strict exits non-zero when no sendable lead is found."
    ].join("\n")
  );
  process.exit(1);
}

function samplePayload(type: IngestType): WebhookIngestPayload | EmailIngestPayload {
  if (type === "email") {
    return {
      provider: "Upwork",
      subject: "Upwork Job Alert: Product photo retoucher needed",
      from: "Upwork <alerts@example.com>",
      date: new Date().toISOString(),
      messageId: `<sample-upwork-retouch-${Date.now()}@example.com>`,
      html:
        '<p>Client needs photo retouching, color correction and background cleanup for ecommerce product photos.</p><a href="https://example.com/jobs/photo-retoucher">View job</a>',
      languageHint: "en",
      metadata: {
        sample: true
      }
    };
  }

  return {
    sourceId: "external-webhook-ingest",
    externalId: `sample-webhook-retouch-${Date.now()}`,
    title: "Product photo retouching for ecommerce catalog",
    body: "Need Photoshop cleanup, color correction, background removal and consistent product photos.",
    url: "https://example.com/jobs/product-photo-retouching",
    budget: "$150",
    postedAt: new Date().toISOString(),
    languageHint: "en",
    metadata: {
      sample: true
    }
  };
}

function readPayload(type: IngestType): unknown {
  const sample = argValue("sample");

  if (sample) {
    if (sample !== "webhook" && sample !== "email") {
      printUsage();
    }

    return samplePayload(sample);
  }

  const file = argValue("file");

  if (!file) {
    printUsage();
  }

  return JSON.parse(readFileSync(resolve(projectRoot, file), "utf8"));
}

function parseType(): IngestType {
  const type = argValue("type") ?? argValue("sample") ?? "webhook";

  if (type !== "webhook" && type !== "email") {
    printUsage();
  }

  return type;
}

function main() {
  const type = parseType();
  const minScore = Number(argValue("min-score") ?? process.env.BOT_AUTO_POST_MIN_SCORE ?? 35);
  const maxAgeHours = Math.max(Number(argValue("max-age-hours") ?? process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1);
  const includeUnknownDates =
    argValue("include-unknown-dates") === "true" || process.env.BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES === "true";
  const payload = readPayload(type);
  const rawLeads =
    type === "email"
      ? normalizeEmailIngestPayload(payload as EmailIngestPayload)
      : normalizeWebhookIngestPayload(payload as WebhookIngestPayload);
  const validation = buildIngestValidation(rawLeads, {
    minScore,
    includeUnknownDates,
    maxAgeHours
  });

  console.log(
    `ingestValidation type=${type} normalized=${validation.normalized} leads=${validation.total} minScore=${minScore} maxAgeHours=${maxAgeHours} includeUnknownDates=${includeUnknownDates}`
  );
  console.log(
    `ingestValidationTotals sendable=${validation.sendable} rejected=${validation.rejected} fresh=${validation.fresh} freshQualified=${validation.freshQualified}`
  );

  for (const lead of validation.items) {
    console.log(
      [
        `  ${lead.sendable ? "SENDABLE" : "SKIP"}`,
        `score=${lead.score}`,
        `qualified=${lead.qualified}`,
        `source=${lead.sourceId}`,
        `postedAt=${lead.postedAt}`,
        `postedAtKnown=${lead.postedAtKnown}`,
        `title="${truncate(lead.title, 90)}"`,
        lead.url ? `url=${lead.url}` : undefined
      ]
        .filter(Boolean)
        .join(" ")
    );
  }

  for (const item of validation.rejectedPreview) {
    console.log(
      `  reject reason=${item.reason} score=${item.lead.score} source=${item.lead.sourceId} title="${truncate(item.lead.title, 90)}"`
    );
  }

  if (hasFlag("strict") && validation.sendable === 0) {
    process.exit(3);
  }
}

main();
