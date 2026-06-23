import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { activeConnectors } from "../connectors/registry.js";

const projectRoot = resolve(fileURLToPath(new URL("../../../..", import.meta.url)));
const printPolicy = process.argv.includes("--print-policy");

const ruLayerSourceIds = [
  "telegram-public-watchlist",
  "hh-vacancies",
  "zarplata-retoucher-jobs",
  "rabota-ru-retoucher-jobs",
  "careerist-retoucher-jobs",
  "avito-retoucher-jobs",
  "rabota1000-retoucher-jobs",
  "gorodrabot-retoucher-jobs",
  "trudvsem-retouch-jobs",
  "kadrof-photo-retouch",
  "remote-job-vacancies"
];

const foreignHighValueSourceIds = [
  "entertainmentcareers-photo-retouch",
  "twine-photoshop-editors",
  "himalayas-photo-jobs",
  "hubstafftalent-photo-jobs",
  "dribbble-photo-jobs",
  "nodesk-photo-jobs",
  "workable-photo-jobs",
  "fashionunited-photo-jobs",
  "fashionworkie-retouch-jobs",
  "coroflot-retoucher-jobs",
  "jobdataapi-photo-jobs",
  "jobicy-photo-jobs",
  "arbeitnow-photo-jobs",
  "workingnomads-photo-jobs",
  "behance-photo-jobs",
  "builtin-photo-jobs",
  "powertofly-photo-jobs",
  "simplyhired-photo-jobs",
  "talentcom-photo-jobs",
  "mediabistro-photo-jobs",
  "majorplayers-photo-jobs",
  "twentyfour-seven-photo-jobs",
  "artisan-talent-photo-jobs",
  "aquent-photo-jobs",
  "roberthalf-photo-jobs",
  "careerjet-photo-retoucher-jobs",
  "reed-photo-retouch-jobs",
  "skipthedrive-photo-jobs",
  "remotive-photo-jobs",
  "virtualvocations-photo-jobs",
  "weworkremotely-photo-jobs",
  "remoteok-photoshop-jobs",
  "remoterocketship-photo-jobs",
  "ifyoucould-retoucher-jobs"
];

const waitingExpansionBridgeSourceIds = [
  "custom-retouch-feeds",
  "brave-search-retouch-jobs",
  "firecrawl-search-retouch-jobs",
  "threads-keyword-search",
  "upwork-photo-jobs",
  "fiverr-photo-briefs",
  "adzuna-photo-jobs",
  "jooble-photo-jobs",
  "superjob-retoucher-jobs"
];

const lowEndOrGeoRiskSourceIds = [
  "upwork-photo-jobs",
  "fiverr-photo-briefs",
  "freelancer-projects",
  "guru-photo-retouch-jobs",
  "truelancer-photo-editing",
  "peopleperhour-image-editing",
  "workana-photo-editing",
  "designcrowd-photoshop-jobs",
  "onlinejobsph-photo-jobs"
];

function parseEnvFile(relativePath: string): Record<string, string> {
  const absolutePath = resolve(projectRoot, relativePath);

  if (!existsSync(absolutePath)) {
    return {};
  }

  const env: Record<string, string> = {};

  for (const line of readFileSync(absolutePath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);

    if (match) {
      env[match[1]] = match[2].replace(/^['"]|['"]$/g, "").trim();
    }
  }

  return env;
}

function envList(env: Record<string, string | undefined>, name: string): string[] {
  return String(env[name] ?? "")
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function missing(expected: string[], actual: Iterable<string>): string[] {
  const actualSet = new Set(actual);
  return expected.filter((item) => !actualSet.has(item));
}

function duplicateItems(items: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const item of items) {
    if (seen.has(item)) {
      duplicates.add(item);
    }
    seen.add(item);
  }

  return [...duplicates].sort();
}

function printPolicyLists() {
  console.log("Source policy");
  console.log(`ruLayerSourceIds=${ruLayerSourceIds.join(",")}`);
  console.log(`foreignHighValueSourceIds=${foreignHighValueSourceIds.join(",")}`);
  console.log(`waitingExpansionBridgeSourceIds=${waitingExpansionBridgeSourceIds.join(",")}`);
  console.log(`lowEndOrGeoRiskSourceIds=${lowEndOrGeoRiskSourceIds.join(",")}`);
  console.log("");
}

const envExample = parseEnvFile(".env.example");
const deployEnvExample = parseEnvFile("deploy/env.production.example");
const projectEnv = {
  ...envExample,
  ...parseEnvFile(".env"),
  ...parseEnvFile(".env.local"),
  ...process.env
};
const connectorById = new Map(activeConnectors.map((connector) => [connector.source.id, connector]));
const connectorIds = [...connectorById.keys()];
const blockers: string[] = [];
const warnings: string[] = [];

if (printPolicy) {
  printPolicyLists();
}

for (const [label, ids] of [
  ["RU layer", ruLayerSourceIds],
  ["foreign high-value layer", foreignHighValueSourceIds],
  ["waiting expansion bridges", waitingExpansionBridgeSourceIds],
  ["low-end/geo-risk sources", lowEndOrGeoRiskSourceIds]
] as const) {
  const duplicates = duplicateItems(ids);
  if (duplicates.length > 0) {
    blockers.push(`${label} policy has duplicate source ids: ${duplicates.join(", ")}`);
  }

  const missingConnectors = missing(ids, connectorIds);
  if (missingConnectors.length > 0) {
    blockers.push(`${label} connectors missing from registry: ${missingConnectors.join(", ")}`);
  }
}

const disabledPolicySources = [...ruLayerSourceIds, ...foreignHighValueSourceIds].filter(
  (sourceId) => connectorById.get(sourceId)?.source.enabled === false
);
if (disabledPolicySources.length > 0) {
  blockers.push(`policy sources disabled in registry: ${disabledPolicySources.join(", ")}`);
}

const nonWaitingExpansionSources = waitingExpansionBridgeSourceIds.filter((sourceId) => {
  const status = connectorById.get(sourceId)?.configuration?.().status ?? "ready";
  return status !== "waiting" && status !== "ready";
});
if (nonWaitingExpansionSources.length > 0) {
  blockers.push(`waiting expansion sources have unexpected configuration status: ${nonWaitingExpansionSources.join(", ")}`);
}

const effectiveExclusions = envList(projectEnv, "BOT_AUTO_POST_EXCLUDE_SOURCE_IDS");
const envExampleExclusions = envList(envExample, "BOT_AUTO_POST_EXCLUDE_SOURCE_IDS");
const deployEnvExclusions = envList(deployEnvExample, "BOT_AUTO_POST_EXCLUDE_SOURCE_IDS");
const missingEffectiveExclusions = missing(lowEndOrGeoRiskSourceIds, effectiveExclusions);
const missingExampleExclusions = missing(lowEndOrGeoRiskSourceIds, envExampleExclusions);
const missingDeployExampleExclusions = missing(lowEndOrGeoRiskSourceIds, deployEnvExclusions);

if (missingEffectiveExclusions.length > 0) {
  blockers.push(`premium exclusions missing: ${missingEffectiveExclusions.join(", ")}`);
}
if (missingExampleExclusions.length > 0) {
  blockers.push(`.env.example premium exclusions missing: ${missingExampleExclusions.join(", ")}`);
}
if (missingDeployExampleExclusions.length > 0) {
  blockers.push(`deploy/env.production.example premium exclusions missing: ${missingDeployExampleExclusions.join(", ")}`);
}

const excludedHighValueSources = foreignHighValueSourceIds.filter((sourceId) => effectiveExclusions.includes(sourceId));
if (excludedHighValueSources.length > 0) {
  warnings.push(`foreign high-value sources are excluded from premium autopost: ${excludedHighValueSources.join(", ")}`);
}

const waitingStatuses = waitingExpansionBridgeSourceIds.map((sourceId) => {
  const status = connectorById.get(sourceId)?.configuration?.().status ?? "ready";
  return `${sourceId}:${status}`;
});

console.log("Source policy audit");
console.log(`RU layer: ${missing(ruLayerSourceIds, connectorIds).length === 0 ? "ok" : "needs review"} count=${ruLayerSourceIds.length}`);
console.log(
  `foreign high-value layer: ${missing(foreignHighValueSourceIds, connectorIds).length === 0 ? "ok" : "needs review"} count=${foreignHighValueSourceIds.length}`
);
console.log(`premium exclusions: ${missingEffectiveExclusions.length === 0 ? "ok" : "needs review"} count=${effectiveExclusions.length}`);
console.log(`waiting expansion bridges: ok ${waitingStatuses.join(" ")}`);
console.log(`low-end/geo-risk excluded: ${lowEndOrGeoRiskSourceIds.join(", ")}`);
console.log("");
console.log(`Blockers: ${blockers.length}`);
for (const blocker of blockers) {
  console.log(`  - ${blocker}`);
}
console.log(`Warnings: ${warnings.length}`);
for (const warning of warnings) {
  console.log(`  - ${warning}`);
}
console.log(blockers.length === 0 ? "Source policy audit: ok" : "Source policy audit: not ready");

if (blockers.length > 0) {
  process.exit(2);
}
