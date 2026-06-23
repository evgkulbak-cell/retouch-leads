import type { LeadConnector } from "./types.js";
import type { SourceDescriptor, SourceRunSummary, SourceSummary } from "../types.js";
import { arbeitnowConnector } from "./arbeitnowConnector.js";
import { adzunaConnector } from "./adzunaConnector.js";
import { artisanTalentConnector } from "./artisanTalentConnector.js";
import { aquentConnector } from "./aquentConnector.js";
import { avitoConnector } from "./avitoConnector.js";
import { behanceConnector } from "./behanceConnector.js";
import { braveSearchConnector } from "./braveSearchConnector.js";
import { builtInConnector } from "./builtInConnector.js";
import { careerjetConnector } from "./careerjetConnector.js";
import { careeristConnector } from "./careeristConnector.js";
import { coroflotConnector } from "./coroflotConnector.js";
import { customRetouchFeedsConnector } from "./customRetouchFeedsConnector.js";
import { demoConnector } from "./demoConnector.js";
import { designCrowdConnector } from "./designCrowdConnector.js";
import { dribbbleConnector } from "./dribbbleConnector.js";
import { entertainmentCareersConnector } from "./entertainmentCareersConnector.js";
import { emailAlertIngestConnector } from "./emailAlertIngestConnector.js";
import { fashionUnitedConnector } from "./fashionUnitedConnector.js";
import { fashionWorkieConnector } from "./fashionWorkieConnector.js";
import { firecrawlSearchConnector } from "./firecrawlSearchConnector.js";
import { fiverrBriefsFeedConnector } from "./fiverrBriefsFeedConnector.js";
import { flruConnector } from "./flruConnector.js";
import { freeLanceUaConnector } from "./freeLanceUaConnector.js";
import { freelancerConnector } from "./freelancerConnector.js";
import { freelanceJobConnector } from "./freelanceJobConnector.js";
import { freelanceRuConnector } from "./freelanceRuConnector.js";
import { guruConnector } from "./guruConnector.js";
import { gorodRabotConnector } from "./gorodRabotConnector.js";
import { hhConnector } from "./hhConnector.js";
import { himalayasConnector } from "./himalayasConnector.js";
import { hubstaffTalentConnector } from "./hubstaffTalentConnector.js";
import { ifYouCouldConnector } from "./ifYouCouldConnector.js";
import { jobDataApiConnector } from "./jobDataApiConnector.js";
import { jobicyConnector } from "./jobicyConnector.js";
import { joobleConnector } from "./joobleConnector.js";
import { kadrofConnector } from "./kadrofConnector.js";
import { kworkConnector } from "./kworkConnector.js";
import { majorPlayersConnector } from "./majorPlayersConnector.js";
import { mediabistroConnector } from "./mediabistroConnector.js";
import { noDeskConnector } from "./noDeskConnector.js";
import { onlineJobsPhConnector } from "./onlineJobsPhConnector.js";
import { plannedSources } from "./placeholders.js";
import { peoplePerHourConnector } from "./peoplePerHourConnector.js";
import { powerToFlyConnector } from "./powerToFlyConnector.js";
import { rabotaRuConnector } from "./rabotaRuConnector.js";
import { rabota1000Connector } from "./rabota1000Connector.js";
import { reedConnector } from "./reedConnector.js";
import { remoteOkConnector } from "./remoteOkConnector.js";
import { remoteJobConnector } from "./remoteJobConnector.js";
import { remoteRocketshipConnector } from "./remoteRocketshipConnector.js";
import { remotiveConnector } from "./remotiveConnector.js";
import { robertHalfConnector } from "./robertHalfConnector.js";
import { simplyHiredConnector } from "./simplyHiredConnector.js";
import { skipTheDriveConnector } from "./skipTheDriveConnector.js";
import { superJobConnector } from "./superJobConnector.js";
import { talentComConnector } from "./talentComConnector.js";
import { telegramPublicConnector } from "./telegramPublicConnector.js";
import { threadsKeywordConnector } from "./threadsKeywordConnector.js";
import { trudvsemConnector } from "./trudvsemConnector.js";
import { truelancerConnector } from "./truelancerConnector.js";
import { twentyFourSevenConnector } from "./twentyFourSevenConnector.js";
import { twineConnector } from "./twineConnector.js";
import { upworkFeedConnector } from "./upworkFeedConnector.js";
import { usemeConnector } from "./usemeConnector.js";
import { virtualVocationsConnector } from "./virtualVocationsConnector.js";
import { weblancerConnector } from "./weblancerConnector.js";
import { weWorkRemotelyConnector } from "./weWorkRemotelyConnector.js";
import { workableConnector } from "./workableConnector.js";
import { workanaConnector } from "./workanaConnector.js";
import { workingNomadsConnector } from "./workingNomadsConnector.js";
import { zarplataConnector } from "./zarplataConnector.js";
import type { LeadStore } from "../storage/leadStore.js";
import { readRuntimeDisabledSourceIds } from "../storage/disabledSourceStore.js";
import { isAutoPostQualifiedLead } from "../core/autopost.js";

export const startupConnectors: LeadConnector[] = [demoConnector];
const eventIngestSources: Array<{
  source: SourceDescriptor;
  message: string;
}> = [
  {
    source: emailAlertIngestConnector.source,
    message: "POST /admin/ingest/email"
  },
  {
    source: {
      id: "external-webhook-ingest",
      title: "External webhook ingest",
      kind: "manual",
      languages: ["ru", "en", "mixed", "unknown"],
      enabled: true,
      method: "POST /admin/ingest/leads from Make, Zapier, email parser, custom scraper, or manual bridge",
      notes:
        "Универсальный событийный вход для источников без безопасного прямого парсинга. После ingest заявки уходят в общий scoring и автопостинг."
    },
    message: "POST /admin/ingest/leads"
  },
  {
    source: {
      id: "manual-social-import",
      title: "Ручной импорт из соцсетей",
      kind: "manual",
      languages: ["ru", "en", "mixed", "unknown"],
      enabled: true,
      method: "POST /admin/import from admin form, CSV/manual bridge, or social monitoring",
      notes:
        "Безопасный событийный слой для источников, где нужен ручной отбор или нет разрешенного API/парсинга."
    },
    message: "POST /admin/import"
  }
];
export const activeConnectors: LeadConnector[] = [
  demoConnector,
  kworkConnector,
  flruConnector,
  freelanceRuConnector,
  freelanceJobConnector,
  weblancerConnector,
  freelancerConnector,
  guruConnector,
  entertainmentCareersConnector,
  upworkFeedConnector,
  fiverrBriefsFeedConnector,
  usemeConnector,
  onlineJobsPhConnector,
  ifYouCouldConnector,
  truelancerConnector,
  peoplePerHourConnector,
  twineConnector,
  himalayasConnector,
  hubstaffTalentConnector,
  dribbbleConnector,
  designCrowdConnector,
  fashionUnitedConnector,
  fashionWorkieConnector,
  coroflotConnector,
  jobDataApiConnector,
  jobicyConnector,
  arbeitnowConnector,
  workingNomadsConnector,
  adzunaConnector,
  joobleConnector,
  behanceConnector,
  builtInConnector,
  powerToFlyConnector,
  noDeskConnector,
  workableConnector,
  simplyHiredConnector,
  talentComConnector,
  mediabistroConnector,
  majorPlayersConnector,
  twentyFourSevenConnector,
  artisanTalentConnector,
  aquentConnector,
  robertHalfConnector,
  careerjetConnector,
  reedConnector,
  skipTheDriveConnector,
  workanaConnector,
  remotiveConnector,
  virtualVocationsConnector,
  weWorkRemotelyConnector,
  remoteOkConnector,
  remoteRocketshipConnector,
  freeLanceUaConnector,
  kadrofConnector,
  remoteJobConnector,
  trudvsemConnector,
  hhConnector,
  zarplataConnector,
  rabotaRuConnector,
  careeristConnector,
  avitoConnector,
  rabota1000Connector,
  gorodRabotConnector,
  superJobConnector,
  customRetouchFeedsConnector,
  braveSearchConnector,
  firecrawlSearchConnector,
  telegramPublicConnector,
  threadsKeywordConnector
];

function envSourceSet(...names: string[]): Set<string> {
  return new Set(
    names.flatMap((name) =>
      (process.env[name] ?? "")
        .split(/[\n,]/)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

export function isSourceDisabled(sourceId: string): boolean {
  return envSourceSet("DISABLED_SOURCE_IDS", "SOURCE_DISABLED_IDS").has(sourceId) || readRuntimeDisabledSourceIds().has(sourceId);
}

function isSourceEnabled(source: SourceDescriptor): boolean {
  return source.enabled && !isSourceDisabled(source.id);
}

export function connectorConfiguration(connector: LeadConnector) {
  return connector.configuration?.();
}

export function isConnectorCollectable(connector: LeadConnector): boolean {
  const configuration = connectorConfiguration(connector);
  return isSourceEnabled(connector.source) && configuration?.status !== "waiting" && configuration?.status !== "event";
}

export function getConnector(sourceId: string): LeadConnector | undefined {
  return activeConnectors.find((connector) => connector.source.id === sourceId);
}

export function getSourceSummaries(store: LeadStore, runs = new Map<string, SourceRunSummary>()): SourceSummary[] {
  const qualifiedMinScore = Number(process.env.BOT_AUTO_POST_MIN_SCORE ?? 35);
  const connectorSummaries: SourceSummary[] = activeConnectors.map((connector) => {
    const configuration = connectorConfiguration(connector);

    return {
      ...connector.source,
      enabled: isSourceEnabled(connector.source),
      collectable: isConnectorCollectable(connector),
      configuration,
      leadCount: store.countBySource(connector.source.id),
      lastLeadAt: store.lastLeadAtBySource(connector.source.id),
      lastQualifiedLeadAt: store.lastQualifiedLeadAtBySource(
        connector.source.id,
        qualifiedMinScore,
        isAutoPostQualifiedLead
      ),
      run: runs.get(connector.source.id) ?? { status: "never" }
    };
  });
  const eventSourceSummaries: SourceSummary[] = eventIngestSources.map(({ source, message }) => ({
    ...source,
    enabled: isSourceEnabled(source),
    collectable: false,
    configuration: {
      status: "event" as const,
      message
    },
    leadCount: store.countBySource(source.id),
    lastLeadAt: store.lastLeadAtBySource(source.id),
    lastQualifiedLeadAt: store.lastQualifiedLeadAtBySource(source.id, qualifiedMinScore, isAutoPostQualifiedLead),
    run: runs.get(source.id) ?? { status: "never" }
  }));
  const plannedSourceSummaries: SourceSummary[] = plannedSources.map((source) => ({
    ...source,
    collectable: false,
    leadCount: store.countBySource(source.id),
    lastLeadAt: store.lastLeadAtBySource(source.id),
    lastQualifiedLeadAt: store.lastQualifiedLeadAtBySource(source.id, qualifiedMinScore, isAutoPostQualifiedLead),
    run: runs.get(source.id) ?? { status: "never" }
  }));

  return [...connectorSummaries, ...eventSourceSummaries, ...plannedSourceSummaries];
}
