import assert from "node:assert/strict";
import {
  buildLeadKeyboard,
  formatFatSourcesMessage,
  formatProductionReadinessMessage,
  formatQueueMessage,
  formatSourcesMessage,
  formatWaitingSourcesSetupMessage
} from "./format.js";
import type { AutoPostDiagnostics, Lead, SourceSummary } from "./types.js";

const lead: Lead = {
  id: "lead_test_feedback",
  sourceId: "telegram-public-watchlist",
  title: "Нужен ретушер",
  body: "Ретушь портретов и цветокоррекция.",
  url: "https://t.me/example/1",
  postedAt: "2026-06-14T10:00:00.000Z",
  language: "ru",
  status: "new",
  score: 80,
  scoreReasons: ["direct_retoucher"],
  tags: ["retouch"]
};

function callbacks(keyboard: ReturnType<typeof buildLeadKeyboard>): string[] {
  return keyboard.inline_keyboard
    .flat()
    .map((button) => ("callback_data" in button ? button.callback_data : undefined))
    .filter((value): value is string => Boolean(value));
}

const retoucherCallbacks = callbacks(buildLeadKeyboard(lead, false));
assert.equal(
  retoucherCallbacks.some((callback) => callback.startsWith("fb:")),
  false,
  "feedback callbacks must not be present in the default retoucher keyboard"
);
assert.deepEqual(retoucherCallbacks, ["claim:lead_test_feedback", "reject:lead_test_feedback", "hide:lead_test_feedback"]);

const adminCallbacks = callbacks(buildLeadKeyboard(lead, false, { includeFeedbackControls: true }));
assert.equal(
  adminCallbacks.filter((callback) => callback.startsWith("fb:")).length,
  6,
  "admin keyboard must include six feedback callbacks"
);
assert.ok(adminCallbacks.includes("fb:not_retouch:lead_test_feedback"));
assert.ok(adminCallbacks.includes("fb:shooting:lead_test_feedback"));

const diagnostics: AutoPostDiagnostics = {
  filters: {
    minScore: 35,
    includeDemo: false,
    includeUnknownDates: false,
    maxAgeHours: 72,
    status: "new"
  },
  totals: {
    unannounced: 2,
    candidates: 0,
    rejected: 2,
    rejectedByReason: {
      demo: 0,
      status: 0,
      excluded_source: 0,
      unknown_date: 0,
      invalid_date: 0,
      too_old: 0,
      low_score: 2,
      off_topic: 0
    }
  },
  candidatesBySource: {},
  rejectedBySource: {
    "telegram-public-watchlist": 2
  },
  rejectedByReasonSource: {
    demo: {},
    status: {},
    excluded_source: {},
    unknown_date: {},
    invalid_date: {},
    too_old: {},
    low_score: {
      "telegram-public-watchlist": 2
    },
    off_topic: {}
  },
  candidatePreview: [],
  rejectedPreview: [],
  rejectedPreviewByReason: {
    demo: [],
    status: [],
    excluded_source: [],
    unknown_date: [],
    invalid_date: [],
    too_old: [],
    low_score: [],
    off_topic: []
  },
  inventory: {
    total: 2,
    fresh: 2,
    freshUnannounced: 2,
    freshAnnounced: 0,
    freshReserved: 0,
    freshByStatus: {
      new: 2,
      triaged: 0,
      claimed: 0,
      rejected: 0,
      archived: 0
    },
    freshBySource: {
      "telegram-public-watchlist": 2
    },
    freshUnannouncedBySource: {
      "telegram-public-watchlist": 2
    },
    freshAnnouncedBySource: {},
    freshReservedBySource: {},
    freshPreview: [],
    freshQualified: 0,
    freshQualifiedUnannounced: 0,
    freshQualifiedAnnounced: 0,
    freshQualifiedReserved: 0,
    freshQualifiedSendable: 0,
    freshQualifiedByStatus: {
      new: 0,
      triaged: 0,
      claimed: 0,
      rejected: 0,
      archived: 0
    },
    freshQualifiedBySource: {},
    freshQualifiedUnannouncedBySource: {},
    freshQualifiedAnnouncedBySource: {},
    freshQualifiedReservedBySource: {},
    freshQualifiedSendableBySource: {},
    freshQualifiedPreview: []
  }
};

const queueMessage = formatQueueMessage(diagnostics);
assert.match(queueMessage, /Собрано в источнике ≠ отправлено в бот/);
assert.match(queueMessage, /Свежие, но не qualified: Telegram: 2/);

const sourcesMessage = formatSourcesMessage([
  {
    id: "telegram-public-watchlist",
    title: "Telegram",
    kind: "watchlist",
    languages: ["ru"],
    enabled: true,
    collectable: true,
    method: "public",
    notes: "test",
    leadCount: 2,
    lastLeadAt: "2026-06-14T10:00:00.000Z",
    run: {
      status: "ok",
      lastCheckedAt: "2026-06-14T10:05:00.000Z",
      lastCollected: 2,
      lastImported: 0
    }
  } satisfies SourceSummary
], diagnostics);
assert.match(sourcesMessage, /collected = сколько источник увидел/);
assert.match(sourcesMessage, /sendable = что прямо сейчас может уйти в бот/);
assert.match(sourcesMessage, /fresh72h 2, qualified72h 0, sendable 0/);

const setupMessage = formatWaitingSourcesSetupMessage([
  {
    id: "brave-search-retouch-jobs",
    title: "Brave Search",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    collectable: false,
    method: "api",
    notes: "test",
    leadCount: 0,
    configuration: {
      status: "waiting",
      message: "Set BRAVE_SEARCH_API_KEY to enable Brave Search API",
      requiredEnv: ["BRAVE_SEARCH_API_KEY"]
    },
    run: {
      status: "never"
    }
  },
  {
    id: "custom-retouch-feeds",
    title: "Custom feeds",
    kind: "feed",
    languages: ["mixed"],
    enabled: true,
    collectable: false,
    method: "feed",
    notes: "test",
    leadCount: 0,
    configuration: {
      status: "waiting",
      message: "Set CUSTOM_RETOUCH_FEED_URLS to enable this feed bridge",
      requiredEnv: ["CUSTOM_RETOUCH_FEED_URLS"]
    },
    run: {
      status: "ok"
    }
  }
] satisfies SourceSummary[]);
assert.match(setupMessage, /BRAVE_SEARCH_API_KEY/);
assert.match(setupMessage, /Минимальные затраты/);
assert.match(setupMessage, /Если нет API/);
assert.match(setupMessage, /npm run sources:configure -- --source brave/);
assert.match(setupMessage, /npm run search:validate -- --source brave/);
assert.match(setupMessage, /CUSTOM_RETOUCH_FEED_URLS/);
assert.match(setupMessage, /npm run sources:configure -- --source custom/);
assert.match(setupMessage, /npm run feed:validate -- --source custom/);
assert.match(setupMessage, /npm run ingest:validate -- --type webhook --file payload\.json --strict/);
assert.match(setupMessage, /POST \/admin\/ingest\/validate/);
assert.match(setupMessage, /основной no-API путь/);
assert.match(setupMessage, /\/fat_check/);
assert.match(setupMessage, /без рестарта/);
assert.match(setupMessage, /следующем market-цикле/);
assert.doesNotMatch(setupMessage, /npm run bot:restart/);

const filteredSetupMessage = formatWaitingSourcesSetupMessage([
  {
    id: "brave-search-retouch-jobs",
    title: "Brave Search",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    collectable: false,
    method: "api",
    notes: "test",
    leadCount: 0,
    configuration: {
      status: "waiting",
      message: "Set BRAVE_SEARCH_API_KEY to enable Brave Search API",
      requiredEnv: ["BRAVE_SEARCH_API_KEY"]
    },
    run: {
      status: "never"
    }
  },
  {
    id: "firecrawl-search-retouch-jobs",
    title: "Firecrawl Search",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    collectable: false,
    method: "api",
    notes: "test",
    leadCount: 0,
    configuration: {
      status: "waiting",
      message: "Set FIRECRAWL_API_KEY to enable Firecrawl Search API",
      requiredEnv: ["FIRECRAWL_API_KEY"]
    },
    run: {
      status: "never"
    }
  }
] satisfies SourceSummary[], "brave-search-retouch-jobs");
assert.match(filteredSetupMessage, /Фильтр: <code>brave-search-retouch-jobs<\/code>/);
assert.match(filteredSetupMessage, /BRAVE_SEARCH_API_KEY/);
assert.doesNotMatch(filteredSetupMessage, /FIRECRAWL_API_KEY/);

const fatSourcesMessage = formatFatSourcesMessage([
  {
    id: "brave-search-retouch-jobs",
    title: "Brave Search",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    collectable: false,
    method: "api",
    notes: "test",
    leadCount: 0,
    configuration: {
      status: "waiting",
      message: "Set BRAVE_SEARCH_API_KEY to enable Brave Search API",
      requiredEnv: ["BRAVE_SEARCH_API_KEY"]
    },
    run: {
      status: "never"
    }
  },
  {
    id: "custom-retouch-feeds",
    title: "Custom feeds",
    kind: "feed",
    languages: ["mixed"],
    enabled: true,
    collectable: true,
    method: "feed",
    notes: "test",
    leadCount: 1,
    configuration: {
      status: "ready",
      message: "1 feed URL configured",
      requiredEnv: ["CUSTOM_RETOUCH_FEED_URLS"]
    },
    run: {
      status: "ok",
      lastCheckedAt: "2026-06-14T10:00:00.000Z",
      lastCollected: 1,
      lastImported: 1
    }
  }
] satisfies SourceSummary[], diagnostics);
assert.match(fatSourcesMessage, /Жирные источники/);
assert.match(fatSourcesMessage, /Ready: 1; waiting: 1; errors: 0; disabled: 0/);
assert.match(fatSourcesMessage, /Brave Search/);
assert.match(fatSourcesMessage, /Custom feeds/);
assert.match(fatSourcesMessage, /npm run sources:fat-check/);

const filteredFatSourcesMessage = formatFatSourcesMessage([
  {
    id: "brave-search-retouch-jobs",
    title: "Brave Search",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    collectable: false,
    method: "api",
    notes: "test",
    leadCount: 0,
    configuration: {
      status: "waiting",
      message: "Set BRAVE_SEARCH_API_KEY to enable Brave Search API",
      requiredEnv: ["BRAVE_SEARCH_API_KEY"]
    },
    run: {
      status: "never"
    }
  },
  {
    id: "custom-retouch-feeds",
    title: "Custom feeds",
    kind: "feed",
    languages: ["mixed"],
    enabled: true,
    collectable: true,
    method: "feed",
    notes: "test",
    leadCount: 1,
    configuration: {
      status: "ready",
      message: "1 feed URL configured",
      requiredEnv: ["CUSTOM_RETOUCH_FEED_URLS"]
    },
    run: {
      status: "ok",
      lastCheckedAt: "2026-06-14T10:00:00.000Z",
      lastCollected: 1,
      lastImported: 1
    }
  }
] satisfies SourceSummary[], diagnostics, "brave-search-retouch-jobs");
assert.match(filteredFatSourcesMessage, /Фильтр: <code>brave-search-retouch-jobs<\/code>/);
assert.match(filteredFatSourcesMessage, /Ready: 0; waiting: 1; errors: 0; disabled: 0/);
assert.match(filteredFatSourcesMessage, /Brave Search/);
assert.doesNotMatch(filteredFatSourcesMessage, /Custom feeds/);

const fatDiagnostics: AutoPostDiagnostics = {
  ...diagnostics,
  rejectedByReasonSource: {
    ...diagnostics.rejectedByReasonSource,
    low_score: {
      "custom-retouch-feeds": 3,
      "telegram-public-watchlist": 99
    },
    too_old: {
      "brave-search-retouch-jobs": 2
    },
    unknown_date: {
      "firecrawl-search-retouch-jobs": 1
    }
  }
};
const fatRejectedMessage = formatFatSourcesMessage([], fatDiagnostics);
assert.match(fatRejectedMessage, /Отсечено fat: low score: 3, старые: 2, без даты: 1/);
assert.doesNotMatch(fatRejectedMessage, /99/);

const productionReadinessMessage = formatProductionReadinessMessage(
  diagnostics,
  [
    {
      id: "telegram-public-watchlist",
      title: "Telegram",
      kind: "telegram",
      languages: ["ru"],
      enabled: true,
      collectable: true,
      method: "public",
      notes: "ok",
      leadCount: 2,
      lastLeadAt: "2026-06-14T10:00:00.000Z",
      lastQualifiedLeadAt: "2026-06-14T10:00:00.000Z",
      run: {
        status: "ok"
      }
    },
    {
      id: "upwork-photo-jobs",
      title: "Upwork",
      kind: "marketplace",
      languages: ["en"],
      enabled: true,
      collectable: false,
      method: "feed",
      notes: "waiting",
      leadCount: 0,
      configuration: {
        status: "waiting",
        requiredEnv: ["UPWORK_FEED_URLS"]
      },
      run: {
        status: "never"
      }
    }
  ] satisfies SourceSummary[],
  {
    autoPostEnabled: true,
    dryRun: false,
    tokenConfigured: true,
    destinationCount: 2,
    allowedUserCount: 2,
    feedbackAdminCount: 1,
    productionRuntimeMode: "",
    containerDetected: false,
    feedback: {
      total: 1,
      sourceCount: 1,
      positive: 1,
      negative: 0,
      goodRate: 1,
      minEvents: 20,
      minSources: 3,
      minGoodRate: 0.5,
      reviewQueueTotal: 52
    }
  }
);
assert.match(productionReadinessMessage, /Боевой чек/);
assert.match(productionReadinessMessage, /не готово к дорогой подписке/);
assert.match(productionReadinessMessage, /независимый runtime не подтвержден/);
assert.match(productionReadinessMessage, /мало feedback/);
assert.match(productionReadinessMessage, /UPWORK_FEED_URLS/);

console.log("bot format tests ok");
