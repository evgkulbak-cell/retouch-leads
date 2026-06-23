import type { AutoPostDiagnostics, Lead, SourceSummary } from "./types.js";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function truncate(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1).trim()}…` : value;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function formatAge(value: string): string | undefined {
  const diffMinutes = Math.max(Math.floor((Date.now() - Date.parse(value)) / 60_000), 0);

  if (diffMinutes < 60) {
    return `${diffMinutes} мин. назад`;
  }

  const diffHours = Math.floor(diffMinutes / 60);

  if (diffHours < 48) {
    return `${diffHours} ч. назад`;
  }

  return undefined;
}

function formatSourceLeadAge(value: string): string {
  const diffMinutes = Math.max(Math.floor((Date.now() - Date.parse(value)) / 60_000), 0);

  if (diffMinutes < 60) {
    return `${diffMinutes} мин назад`;
  }

  const diffHours = Math.floor(diffMinutes / 60);

  if (diffHours < 48) {
    return `${diffHours} ч назад`;
  }

  return `${Math.floor(diffHours / 24)} д назад`;
}

function sourceLabel(sourceId: string): string {
  const labels: Record<string, string> = {
    "demo-feed": "Демо",
    "reddit-photoshoprequest": "Reddit PhotoshopRequest",
    "hh-vacancies": "HH",
    "telegram-watchlist": "Telegram",
    "kwork-projects": "Kwork",
    "flru-projects": "FL.ru",
    "freelance-ru-projects": "Freelance.ru",
    "freelancejob-posts": "FreelanceJob",
    "weblancer-photo-processing": "Weblancer",
    "upwork-photo-jobs": "Upwork",
    "fiverr-photo-briefs": "Fiverr Briefs",
    "guru-photo-retouch-jobs": "Guru",
    "entertainmentcareers-photo-retouch": "EntertainmentCareers",
    "truelancer-photo-editing": "Truelancer",
    "peopleperhour-image-editing": "PeoplePerHour",
    "twine-photoshop-editors": "Twine",
    "himalayas-photo-jobs": "Himalayas",
    "hubstafftalent-photo-jobs": "Hubstaff Talent",
    "dribbble-photo-jobs": "Dribbble Jobs",
    "designcrowd-photoshop-jobs": "DesignCrowd",
    "nodesk-photo-jobs": "NoDesk",
    "fashionunited-photo-jobs": "FashionUnited",
    "fashionworkie-retouch-jobs": "Fashion Workie",
    "coroflot-retoucher-jobs": "Coroflot",
    "jobdataapi-photo-jobs": "JobDataAPI",
    "jobicy-photo-jobs": "Jobicy",
    "arbeitnow-photo-jobs": "Arbeitnow",
    "workingnomads-photo-jobs": "WorkingNomads",
    "adzuna-photo-jobs": "Adzuna",
    "jooble-photo-jobs": "Jooble",
    "behance-photo-jobs": "Behance",
    "simplyhired-photo-jobs": "SimplyHired",
    "talentcom-photo-jobs": "Talent.com",
    "twentyfour-seven-photo-jobs": "24 Seven",
    "artisan-talent-photo-jobs": "Artisan Talent",
    "aquent-photo-jobs": "Aquent",
    "roberthalf-photo-jobs": "Robert Half",
    "careerjet-photo-retoucher-jobs": "Careerjet",
    "reed-photo-retouch-jobs": "Reed",
    "skipthedrive-photo-jobs": "SkipTheDrive",
    "workana-photo-editing": "Workana",
    "remotive-photo-jobs": "Remotive",
    "virtualvocations-photo-jobs": "Virtual Vocations",
    "weworkremotely-photo-jobs": "We Work Remotely",
    "remoteok-photoshop-jobs": "RemoteOK",
    "free-lance-ua-retouch": "Free-lance.ua",
    "kadrof-photo-retouch": "Kadrof",
    "remote-job-vacancies": "Remote-job",
    "trudvsem-retouch-jobs": "Trudvsem",
    "zarplata-retoucher-jobs": "Zarplata.ru",
    "rabota-ru-retoucher-jobs": "Rabota.ru",
    "careerist-retoucher-jobs": "Careerist",
    "rabota1000-retoucher-jobs": "Rabota1000",
    "gorodrabot-retoucher-jobs": "GorodRabot",
    "superjob-retoucher-jobs": "SuperJob",
    "useme-photo-retouch-jobs": "Useme",
    "onlinejobsph-photo-jobs": "OnlineJobs.ph",
    "ifyoucould-retoucher-jobs": "If You Could",
    "brave-search-retouch-jobs": "Brave Search",
    "firecrawl-search-retouch-jobs": "Firecrawl Search",
    "email-alert-ingest": "Email alerts",
    "custom-retouch-feeds": "Custom feeds",
    "telegram-public-watchlist": "Telegram",
    "threads-keyword-search": "Threads",
    "manual-social-import": "Ручной импорт",
    "external-webhook-ingest": "External ingest",
    "vk-public-watchlist": "VK"
  };

  return labels[sourceId] ?? sourceId;
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(new Date(value));
}

function formatSourceRunTime(source: SourceSummary): string {
  if (!source.run.lastCheckedAt) {
    if (source.kind === "manual") {
      return "по событию";
    }

    return "никогда";
  }

  return formatDateTime(source.run.lastCheckedAt);
}

function formatCount(value: number | undefined): string {
  return value === undefined ? "?" : String(value);
}

function statusMark(source: SourceSummary): string {
  if (source.configuration?.status === "waiting") {
    return "🟡";
  }

  if (source.configuration?.status === "event") {
    return "🟣";
  }

  if (source.run.status === "ok") {
    return "🟢";
  }

  if (source.run.status === "error") {
    return "🔴";
  }

  return "⚪";
}

function sourceAgeMinutes(source: SourceSummary): number | undefined {
  if (!source.run.lastCheckedAt) {
    return undefined;
  }

  const parsed = Date.parse(source.run.lastCheckedAt);

  if (Number.isNaN(parsed)) {
    return undefined;
  }

  return Math.floor((Date.now() - parsed) / 60_000);
}

function sourceNotice(lead: Lead): string | undefined {
  const provider = typeof lead.metadata?.provider === "string" ? lead.metadata.provider : undefined;
  const abroadOnlySources = new Set([
    "upwork-photo-jobs",
    "fiverr-photo-briefs",
    "freelancer-projects"
  ]);

  const foreignAccountCheckSources = new Set([
    "truelancer-photo-editing",
    "guru-photo-retouch-jobs",
    "peopleperhour-image-editing",
    "twine-photoshop-editors",
    "himalayas-photo-jobs",
    "hubstafftalent-photo-jobs",
    "dribbble-photo-jobs",
    "designcrowd-photoshop-jobs",
    "nodesk-photo-jobs",
    "fashionunited-photo-jobs",
    "fashionworkie-retouch-jobs",
    "coroflot-retoucher-jobs",
    "jobdataapi-photo-jobs",
    "workana-photo-editing",
    "remotive-photo-jobs",
    "virtualvocations-photo-jobs",
    "weworkremotely-photo-jobs",
    "remoteok-photoshop-jobs",
    "jobicy-photo-jobs",
    "arbeitnow-photo-jobs",
    "workingnomads-photo-jobs",
    "adzuna-photo-jobs",
    "jooble-photo-jobs",
    "behance-photo-jobs",
    "simplyhired-photo-jobs",
    "talentcom-photo-jobs",
    "twentyfour-seven-photo-jobs",
    "entertainmentcareers-photo-retouch",
    "useme-photo-retouch-jobs",
    "onlinejobsph-photo-jobs",
    "ifyoucould-retoucher-jobs",
    "artisan-talent-photo-jobs",
    "aquent-photo-jobs",
    "roberthalf-photo-jobs",
    "careerjet-photo-retoucher-jobs",
    "reed-photo-retouch-jobs",
    "skipthedrive-photo-jobs",
    "brave-search-retouch-jobs",
    "firecrawl-search-retouch-jobs"
  ]);

  if (abroadOnlySources.has(lead.sourceId) || provider === "upwork" || provider === "fiverr") {
    return "⚠️ Зарубежная площадка: подходит тем, кто может легально работать и получать оплату не как резидент РФ.";
  }

  if (
    foreignAccountCheckSources.has(lead.sourceId) ||
    provider === "linkedin" ||
    provider === "indeed" ||
    provider === "jooble"
  ) {
    return "🌍 EN/зарубежный источник: перед откликом проверь аккаунт, правила площадки и payout.";
  }

  return undefined;
}

function fitReasons(reasons: string[]): string | undefined {
  const usefulReasons = reasons
    .filter((reason) => !/мало сигналов/i.test(reason))
    .slice(0, 3);

  return usefulReasons.length ? `🎯 ${escapeHtml(usefulReasons.join("; "))}` : undefined;
}

function topSourceCounts(counts: Record<string, number> | undefined, limit: number): string | undefined {
  const lines = Object.entries(counts ?? {})
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([sourceId, count]) => `${escapeHtml(sourceLabel(sourceId))}: ${count}`);

  return lines.length ? lines.join("; ") : undefined;
}

function sourceCountDelta(
  totalCounts: Record<string, number> | undefined,
  matchedCounts: Record<string, number> | undefined
): Record<string, number> {
  const result: Record<string, number> = {};

  for (const [sourceId, count] of Object.entries(totalCounts ?? {})) {
    const delta = count - (matchedCounts?.[sourceId] ?? 0);

    if (delta > 0) {
      result[sourceId] = delta;
    }
  }

  return result;
}

function lowScorePreview(diagnostics: AutoPostDiagnostics): string | undefined {
  const items = (diagnostics.rejectedPreviewByReason?.low_score ?? [])
    .slice(0, 3)
    .map((item) => `• ${escapeHtml(sourceLabel(item.lead.sourceId))} ${item.lead.score}: ${escapeHtml(truncate(item.lead.title, 70))}`);

  return items.length ? items.join("\n") : undefined;
}

function rejectedPreview(diagnostics: AutoPostDiagnostics): string | undefined {
  const items = diagnostics.rejectedPreview
    .slice(0, 5)
    .map(
      (item) =>
        `• ${escapeHtml(item.reason)} ${escapeHtml(sourceLabel(item.lead.sourceId))} ${item.lead.score}: ${escapeHtml(truncate(item.lead.title, 70))}`
    );

  return items.length ? items.join("\n") : undefined;
}

export function formatLeadMessage(lead: Lead): string {
  const channel = typeof lead.metadata?.channel === "string" ? ` @${escapeHtml(lead.metadata.channel)}` : "";
  const provider = typeof lead.metadata?.provider === "string" ? ` · ${escapeHtml(lead.metadata.provider)}` : "";
  const source = `${escapeHtml(sourceLabel(lead.sourceId))}${channel}${provider}`;
  const age = formatAge(lead.postedAt);
  const notice = sourceNotice(lead);
  const facts = [
    lead.budget ? `💰 ${escapeHtml(lead.budget)}` : undefined,
    lead.deadline ? `⏱ ${escapeHtml(lead.deadline)}` : undefined,
    lead.metadata?.postedAtKnown === false
      ? "🗓 дата не указана"
      : `🗓 ${formatDate(lead.postedAt)}${age ? ` · ${age}` : ""}`
  ].filter((line): line is string => Boolean(line));

  return [
    `<b>Новая заявка</b> | ${lead.language.toUpperCase()} | <b>${source}</b>`,
    "",
    `<b>${escapeHtml(lead.title)}</b>`,
    escapeHtml(truncate(lead.body, 520)),
    notice ? `\n${escapeHtml(notice)}` : undefined,
    fitReasons(lead.scoreReasons),
    "",
    facts.join("   ")
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildLeadKeyboard(
  lead: Lead,
  _exposeSourceUrls: boolean,
  options: { includeFeedbackControls?: boolean } = {}
) {
  const openRow = lead.url ? [[{ text: "Открыть заказ", url: lead.url }]] : [];
  const feedbackRows = options.includeFeedbackControls
    ? [
        [
          { text: "✅ Ок", callback_data: `fb:good:${lead.id}` },
          { text: "🖼 Не ретушь", callback_data: `fb:not_retouch:${lead.id}` },
          { text: "📷 Съемка", callback_data: `fb:shooting:${lead.id}` }
        ],
        [
          { text: "🎨 Дизайн", callback_data: `fb:design:${lead.id}` },
          { text: "🗓 Старое", callback_data: `fb:old:${lead.id}` },
          { text: "🚫 Спам", callback_data: `fb:spam:${lead.id}` }
        ]
      ]
    : [];

  return {
    inline_keyboard: [
      ...openRow,
      ...feedbackRows,
      [
        { text: "Забрал", callback_data: `claim:${lead.id}` },
        { text: "Не подходит", callback_data: `reject:${lead.id}` },
        { text: "Скрыть", callback_data: `hide:${lead.id}` }
      ]
    ]
  };
}

export function formatQueueMessage(diagnostics: AutoPostDiagnostics): string {
  const rejected = diagnostics.totals.rejectedByReason;
  const excluded = rejected.excluded_source ?? 0;
  const inventory = diagnostics.inventory;
  const candidatePreview = diagnostics.candidatePreview
    .slice(0, 5)
    .map((lead) => `• ${escapeHtml(sourceLabel(lead.sourceId))} ${lead.score}: ${escapeHtml(truncate(lead.title, 80))}`)
    .join("\n");
  const freshQualifiedSources = topSourceCounts(inventory.freshQualifiedBySource, 6);
  const lowScoreSources = topSourceCounts(diagnostics.rejectedByReasonSource?.low_score, 6);
  const excludedSources = topSourceCounts(diagnostics.rejectedByReasonSource?.excluded_source, 6);
  const oldSources = topSourceCounts(diagnostics.rejectedByReasonSource?.too_old, 6);
  const unknownDateSources = topSourceCounts(diagnostics.rejectedByReasonSource?.unknown_date, 6);
  const freshNotQualifiedSources = topSourceCounts(
    sourceCountDelta(inventory.freshBySource, inventory.freshQualifiedBySource),
    6
  );
  const examples = rejectedPreview(diagnostics);
  const mainReason =
    diagnostics.totals.candidates > 0
      ? "есть готовые к отправке заявки"
      : inventory.freshQualified > 0 && inventory.freshQualifiedSendable === 0
        ? "подходящие свежие уже отправлены или зарезервированы"
        : inventory.freshUnannounced > 0
          ? "свежие есть, но они отсечены фильтрами"
          : diagnostics.totals.unannounced > 0
            ? "неразосланные есть, но они старые/неподходящие"
            : "очередь пустая";

  return [
    "<b>Очередь отправки</b>",
    `Итог: <b>${escapeHtml(mainReason)}</b>`,
    `Готово к отправке сейчас: <b>${diagnostics.totals.candidates}</b>`,
    "",
    `<b>Свежие за ${diagnostics.filters.maxAgeHours}ч</b>`,
    `Всего: ${inventory.fresh}; уже отправлены: ${inventory.freshAnnounced}; неотправлены: ${inventory.freshUnannounced}; reserved: ${inventory.freshReserved}`,
    `Qualified score≥${diagnostics.filters.minScore}: ${inventory.freshQualified}; отправлены: ${inventory.freshQualifiedAnnounced}; неотправлены: ${inventory.freshQualifiedUnannounced}; sendable: ${inventory.freshQualifiedSendable}`,
    "Собрано в источнике ≠ отправлено в бот. Отправка идет только если заявка fresh + qualified + new + unannounced.",
    freshQualifiedSources ? `Qualified источники: ${freshQualifiedSources}` : undefined,
    freshNotQualifiedSources ? `Свежие, но не qualified: ${freshNotQualifiedSources}` : undefined,
    "",
    "<b>Почему не ушло</b>",
    `Всего неразосланных: ${diagnostics.totals.unannounced}; отсечено: ${diagnostics.totals.rejected}`,
    `lowScore=${rejected.low_score}; excluded=${excluded}; старые=${rejected.too_old}; unknownDate=${rejected.unknown_date}; status=${rejected.status}; demo=${rejected.demo}; offTopic=${rejected.off_topic}`,
    lowScoreSources ? `LowScore источники: ${lowScoreSources}` : undefined,
    excludedSources ? `Исключены из premium: ${excludedSources}` : undefined,
    oldSources ? `Старые источники: ${oldSources}` : undefined,
    unknownDateSources ? `Без даты: ${unknownDateSources}` : undefined,
    candidatePreview ? `\n<b>Ближайшие к отправке</b>\n${candidatePreview}` : undefined,
    examples ? `\n<b>Примеры отсечения</b>\n${examples}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatBotStatusMessage(
  diagnostics: AutoPostDiagnostics,
  sources: SourceSummary[],
  config: {
    autoPostEnabled: boolean;
    dryRun: boolean;
    targetChatConfigured: boolean;
    allowedUserCount: number;
    fullIntervalSeconds: number;
    fastIntervalSeconds: number;
    marketIntervalSeconds: number;
    threadsIntervalSeconds: number;
    sendIntervalSeconds: number;
    fastSourceIds: string[];
    marketSourceIds: string[];
    threadsSourceIds: string[];
    staleAfterMinutes: number;
  }
): string {
  const rejected = diagnostics.totals.rejectedByReason;
  const inventory = diagnostics.inventory;
  const freshByStatus = inventory.freshByStatus;
  const freshQualifiedByStatus = inventory.freshQualifiedByStatus;
  const activeSources = sources.filter((source) => source.enabled);
  const collectableSources = activeSources.filter((source) => source.collectable);
  const sourceErrors = activeSources.filter((source) => source.run.status === "error");
  const waitingSources = activeSources.filter((source) => source.configuration?.status === "waiting");
  const realActiveSources = activeSources.filter((source) => source.id !== "demo-feed");
  const maxLeadAgeMs = diagnostics.filters.maxAgeHours * 60 * 60 * 1000;
  const sourcesWithLeads = realActiveSources.filter((source) => source.lastLeadAt);
  const sourcesWithQualifiedLeads = realActiveSources.filter((source) => source.lastQualifiedLeadAt);
  const freshLeadSources = sourcesWithLeads.filter((source) => {
    const lastLeadAt = Date.parse(source.lastLeadAt ?? "");
    return Number.isFinite(lastLeadAt) && Date.now() - lastLeadAt <= maxLeadAgeMs;
  });
  const freshQualifiedLeadSources = sourcesWithQualifiedLeads.filter((source) => {
    const lastLeadAt = Date.parse(source.lastQualifiedLeadAt ?? "");
    return Number.isFinite(lastLeadAt) && Date.now() - lastLeadAt <= maxLeadAgeMs;
  });
  const recentQualifiedLeadSources = sourcesWithQualifiedLeads
    .slice()
    .sort((left, right) => Date.parse(right.lastQualifiedLeadAt ?? "") - Date.parse(left.lastQualifiedLeadAt ?? ""))
    .slice(0, 5)
    .map(
      (source) =>
        `• ${escapeHtml(sourceLabel(source.id))}: ${escapeHtml(formatSourceLeadAge(source.lastQualifiedLeadAt ?? ""))}`
    )
    .join("\n");
  const recentLeadSources = sourcesWithLeads
    .slice()
    .sort((left, right) => Date.parse(right.lastLeadAt ?? "") - Date.parse(left.lastLeadAt ?? ""))
    .slice(0, 5)
    .map((source) => `• ${escapeHtml(sourceLabel(source.id))}: ${escapeHtml(formatSourceLeadAge(source.lastLeadAt ?? ""))}`)
    .join("\n");
  const staleSources = activeSources.filter((source) => {
    const ageMinutes = sourceAgeMinutes(source);
    return source.run.status === "ok" && ageMinutes !== undefined && ageMinutes > config.staleAfterMinutes;
  });
  const delivery = config.targetChatConfigured
    ? "целевой чат/канал"
    : config.allowedUserCount > 0
      ? `личка whitelist: ${config.allowedUserCount}`
      : config.dryRun
        ? "dry-run"
        : "не настроено";
  const candidatePreview = diagnostics.candidatePreview
    .slice(0, 3)
    .map((lead) => `• ${escapeHtml(sourceLabel(lead.sourceId))}: ${escapeHtml(truncate(lead.title, 80))}`)
    .join("\n");
  const lowScoreSources = topSourceCounts(diagnostics.rejectedByReasonSource?.low_score, 5);
  const excludedSources = topSourceCounts(diagnostics.rejectedByReasonSource?.excluded_source, 5);
  const offTopicSources = topSourceCounts(diagnostics.rejectedByReasonSource?.off_topic, 5);
  const lowScoreExamples = lowScorePreview(diagnostics);
  const freshQualifiedSources = topSourceCounts(inventory.freshQualifiedBySource, 5);
  const excluded = rejected.excluded_source ?? 0;

  return [
    "<b>Статус автопоста</b>",
    `Автопост: <b>${config.autoPostEnabled ? "включен" : "выключен"}</b>   Dry-run: <b>${config.dryRun ? "да" : "нет"}</b>`,
    `Получатель: ${escapeHtml(delivery)}`,
    `Интервалы: Telegram ${config.fastIntervalSeconds}с, биржи ${config.marketIntervalSeconds}с, Threads ${config.threadsIntervalSeconds}с, остальные ${config.fullIntervalSeconds}с, отправка ${config.sendIntervalSeconds}с`,
    `Fast Telegram: ${escapeHtml(config.fastSourceIds.join(", ") || "нет")}`,
    `Fast биржи/feed: ${escapeHtml(config.marketSourceIds.join(", ") || "нет")}`,
    `Threads: ${escapeHtml(config.threadsSourceIds.join(", ") || "нет")}`,
    "",
    `<b>Очередь</b>`,
    `Кандидатов к отправке сейчас: <b>${diagnostics.totals.candidates}</b>`,
    `Неразосланных всего: ${diagnostics.totals.unannounced}; отсечено: ${diagnostics.totals.rejected}`,
    `Причины: lowScore=${rejected.low_score} excluded=${excluded} offTopic=${rejected.off_topic} tooOld=${rejected.too_old} unknownDate=${rejected.unknown_date} status=${rejected.status} demo=${rejected.demo}`,
    `Свежих лидов в окне ${diagnostics.filters.maxAgeHours}ч: ${inventory.fresh}; уже отправлены: ${inventory.freshAnnounced}; неразосланы: ${inventory.freshUnannounced}; зарезервированы: ${inventory.freshReserved}`,
    `Статусы свежих: new=${freshByStatus.new} triaged=${freshByStatus.triaged} claimed=${freshByStatus.claimed} rejected=${freshByStatus.rejected} archived=${freshByStatus.archived}`,
    `Свежих qualified score≥${diagnostics.filters.minScore}: ${inventory.freshQualified}; уже отправлены: ${inventory.freshQualifiedAnnounced}; неразосланы: ${inventory.freshQualifiedUnannounced}; готовы к отправке: ${inventory.freshQualifiedSendable}`,
    `Статусы qualified: new=${freshQualifiedByStatus.new} triaged=${freshQualifiedByStatus.triaged} claimed=${freshQualifiedByStatus.claimed} rejected=${freshQualifiedByStatus.rejected} archived=${freshQualifiedByStatus.archived}`,
    freshQualifiedSources ? `Qualified по источникам: ${freshQualifiedSources}` : undefined,
    lowScoreSources ? `LowScore по источникам: ${lowScoreSources}` : undefined,
    excludedSources ? `Исключены из premium: ${excludedSources}` : undefined,
    offTopicSources ? `OffTopic по источникам: ${offTopicSources}` : undefined,
    lowScoreExamples ? `<b>Примеры lowScore</b>\n${lowScoreExamples}` : undefined,
    candidatePreview ? `\n<b>Ближайшие к отправке</b>\n${candidatePreview}` : undefined,
    "",
    `<b>Источники</b>`,
    `Реально собираются сейчас: ${collectableSources.length}; всего включено: ${activeSources.length}; ошибок: ${sourceErrors.length}; ждут настройки: ${waitingSources.length}; давно не проверялись: ${staleSources.length}`,
    `Свежие источники с лидами за ${diagnostics.filters.maxAgeHours}ч: ${freshLeadSources.length}; источники с историей лидов: ${sourcesWithLeads.length}; без лидов: ${realActiveSources.length - sourcesWithLeads.length}`,
    `Свежие источники с qualified-заявками за ${diagnostics.filters.maxAgeHours}ч: ${freshQualifiedLeadSources.length}; источники с qualified-историей: ${sourcesWithQualifiedLeads.length}; без qualified: ${realActiveSources.length - sourcesWithQualifiedLeads.length}`,
    recentQualifiedLeadSources
      ? `<b>Последние qualified-заявки по источникам</b>\n${recentQualifiedLeadSources}`
      : "Qualified-заявок по источникам пока нет.",
    recentLeadSources ? `<b>Последние найденные лиды по источникам</b>\n${recentLeadSources}` : "Последних найденных лидов по источникам пока нет.",
    waitingSources.length
      ? waitingSources
          .slice(0, 10)
          .map((source) => `🟡 ${escapeHtml(sourceLabel(source.id))}: ${escapeHtml(truncate(source.configuration?.message ?? "нужна настройка", 90))}`)
          .join("\n")
      : undefined,
    sourceErrors.length
      ? sourceErrors
          .slice(0, 10)
          .map((source) => `🔴 ${escapeHtml(sourceLabel(source.id))}: ${escapeHtml(truncate(source.run.lastError ?? "ошибка", 90))}`)
          .join("\n")
      : "Критичных ошибок источников нет."
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatProductionReadinessMessage(
  diagnostics: AutoPostDiagnostics,
  sources: SourceSummary[],
  config: {
    autoPostEnabled: boolean;
    dryRun: boolean;
    tokenConfigured: boolean;
    destinationCount: number;
    allowedUserCount: number;
    feedbackAdminCount: number;
    productionRuntimeMode?: string;
    containerDetected?: boolean;
    feedback?: {
      total: number;
      sourceCount: number;
      positive: number;
      negative: number;
      goodRate?: number;
      minEvents: number;
      minSources: number;
      minGoodRate: number;
      reviewQueueTotal?: number;
    };
  }
): string {
  const activeSources = sources.filter((source) => source.enabled);
  const collectableSources = activeSources.filter((source) => source.collectable);
  const sourceErrors = activeSources.filter((source) => source.run.status === "error");
  const waitingSources = activeSources.filter((source) => source.configuration?.status === "waiting");
  const noLeadSources = activeSources.filter((source) => source.kind !== "manual" && !source.lastLeadAt);
  const freshQualifiedSources = topSourceCounts(diagnostics.inventory.freshQualifiedBySource, 8);
  const premiumExcluded = diagnostics.totals.rejectedByReason.excluded_source ?? 0;
  const runtimeMode = config.productionRuntimeMode?.trim() ?? "";
  const runtimeModeReady =
    ["vps", "container", "mac-launchagent-installed"].includes(runtimeMode) &&
    (runtimeMode !== "container" || config.containerDetected === true);
  const feedback = config.feedback;
  const feedbackGoodRateOk = feedback?.goodRate === undefined || feedback.goodRate >= feedback.minGoodRate;
  const blockers = [
    !config.tokenConfigured ? "TELEGRAM_BOT_TOKEN не настроен" : undefined,
    config.dryRun ? "BOT_DRY_RUN включен или Telegram token отсутствует" : undefined,
    config.destinationCount === 0 ? "нет получателей Telegram" : undefined,
    !config.autoPostEnabled ? "BOT_AUTO_POST_ENABLED выключен" : undefined,
    collectableSources.length === 0 ? "нет collectable источников" : undefined,
    sourceErrors.length > 0 ? `ошибки источников: ${sourceErrors.length}` : undefined,
    !runtimeModeReady
      ? "независимый runtime не подтвержден: нужен PRODUCTION_RUNTIME_MODE=vps|container|mac-launchagent-installed после реального деплоя"
      : undefined,
    feedback && feedback.total < feedback.minEvents
      ? `мало feedback для дорогой подписки: ${feedback.total}/${feedback.minEvents}`
      : undefined,
    feedback && feedback.total >= feedback.minEvents && feedback.sourceCount < feedback.minSources
      ? `мало источников покрыто feedback: ${feedback.sourceCount}/${feedback.minSources}`
      : undefined,
    feedback && !feedbackGoodRateOk
      ? `good-rate ниже пола: ${Math.round((feedback.goodRate ?? 0) * 100)}%/${Math.round(feedback.minGoodRate * 100)}%`
      : undefined
  ].filter(Boolean);
  const warnings = [
    waitingSources.length > 0 ? `ждут ключи/feed: ${waitingSources.length}` : undefined,
    diagnostics.inventory.freshQualified === 0 ? "нет свежих qualified заявок в текущем окне" : undefined,
    noLeadSources.length > 10 ? `много источников без лидов: ${noLeadSources.length}` : undefined,
    config.feedbackAdminCount === 0 ? "не настроены feedback/admin пользователи" : undefined
  ].filter(Boolean);
  const waitingLines = waitingSources
    .slice(0, 8)
    .map((source) => {
      const required = source.configuration?.requiredEnv?.join(", ") || source.configuration?.message || "нужна настройка";
      return `• ${escapeHtml(sourceLabel(source.id))}: <code>${escapeHtml(required)}</code>`;
    })
    .join("\n");

  return [
    "<b>Боевой чек бота</b>",
    blockers.length === 0
      ? "Статус: <b>готово к дорогой подписке</b>"
      : "Статус: <b>не готово к дорогой подписке</b>",
    "",
    `<b>Доставка</b>: dryRun=${config.dryRun ? "да" : "нет"}; получателей=${config.destinationCount}; whitelist=${config.allowedUserCount}; feedback admins=${config.feedbackAdminCount}`,
    `<b>Runtime</b>: mode=${escapeHtml(runtimeMode || "unknown")}; container=${config.containerDetected ? "да" : "нет"}`,
    feedback
      ? `<b>Feedback</b>: ${feedback.total}/${feedback.minEvents} оценок; источников=${feedback.sourceCount}/${feedback.minSources}; good=${feedback.positive}; negative=${feedback.negative}; goodRate=${feedback.goodRate === undefined ? "n/a" : `${Math.round(feedback.goodRate * 100)}%`}; queue=${feedback.reviewQueueTotal ?? "?"}`
      : undefined,
    `<b>Автопост</b>: ${config.autoPostEnabled ? "включен" : "выключен"}; candidates=${diagnostics.totals.candidates}; sendable=${diagnostics.inventory.freshQualifiedSendable}; freshQualified=${diagnostics.inventory.freshQualified}; premiumExcluded=${premiumExcluded}`,
    `<b>Источники</b>: active=${activeSources.length}; collectable=${collectableSources.length}; waiting=${waitingSources.length}; errors=${sourceErrors.length}`,
    freshQualifiedSources ? `Qualified за ${diagnostics.filters.maxAgeHours}ч: ${freshQualifiedSources}` : undefined,
    "",
    blockers.length ? `<b>Блокеры</b>\n${blockers.map((item) => `• ${escapeHtml(String(item))}`).join("\n")}` : "<b>Блокеры</b>\nнет",
    warnings.length ? `<b>Предупреждения</b>\n${warnings.map((item) => `• ${escapeHtml(String(item))}`).join("\n")}` : undefined,
    waitingLines ? `<b>Что подключать для большего охвата</b>\n${waitingLines}` : undefined,
    "",
    "Операционные команды: /queue, /sources, /source_admin, /feedback, /setup_sources"
  ]
    .filter(Boolean)
    .join("\n");
}

function sourceAutoPostStats(source: SourceSummary, diagnostics?: AutoPostDiagnostics): string | undefined {
  const inventory = diagnostics?.inventory;

  if (!inventory) {
    return undefined;
  }

  const fresh = inventory.freshBySource[source.id] ?? 0;
  const freshQualified = inventory.freshQualifiedBySource[source.id] ?? 0;
  const sendable = inventory.freshQualifiedSendableBySource[source.id] ?? 0;

  if (!fresh && !freshQualified && !sendable && !source.lastLeadAt) {
    return undefined;
  }

  return [
    `fresh${diagnostics.filters.maxAgeHours}h ${formatCount(fresh)}`,
    `qualified${diagnostics.filters.maxAgeHours}h ${formatCount(freshQualified)}`,
    `sendable ${formatCount(sendable)}`
  ].join(", ");
}

export function formatSourcesMessage(sources: SourceSummary[], diagnostics?: AutoPostDiagnostics): string {
  const activeSources = sources.filter((source) => source.enabled);
  const disabledCount = sources.filter((source) => !source.enabled).length;
  const collectableCount = activeSources.filter((source) => source.collectable).length;
  const okCount = activeSources.filter((source) => source.run.status === "ok").length;
  const errorCount = activeSources.filter((source) => source.run.status === "error").length;
  const neverCount = activeSources.filter((source) => source.run.status === "never" && source.kind !== "manual").length;
  const waitingCount = activeSources.filter((source) => source.configuration?.status === "waiting").length;
  const orderedSources = [...activeSources].sort((left, right) => {
    const statusRank = { error: 0, waiting: 1, never: 2, event: 3, ok: 4, ready: 4 };
    const leftRank = left.configuration?.status === "waiting" ? statusRank.waiting : statusRank[left.run.status];
    const rightRank = right.configuration?.status === "waiting" ? statusRank.waiting : statusRank[right.run.status];

    if (leftRank !== rightRank) {
      return leftRank - rightRank;
    }

    return (right.run.lastCheckedAt ?? "").localeCompare(left.run.lastCheckedAt ?? "");
  });
  const lines = orderedSources.slice(0, 25).map((source) => {
    const lastRun = formatSourceRunTime(source);
    const autopostStats = sourceAutoPostStats(source, diagnostics);
    const runStats = [
      `checked ${lastRun}`,
      `collected ${formatCount(source.run.lastCollected)}`,
      `new ${formatCount(source.run.lastImported)}`,
      `lead ${source.lastLeadAt ? formatSourceLeadAge(source.lastLeadAt) : "нет"}`,
      `qualified ${source.lastQualifiedLeadAt ? formatSourceLeadAge(source.lastQualifiedLeadAt) : "нет"}`,
      autopostStats
    ].filter(Boolean).join(", ");
    const error = source.run.status === "error" && source.run.lastError
      ? ` — ${escapeHtml(truncate(source.run.lastError, 70))}`
      : "";
    const configuration =
      source.configuration?.status === "waiting" || source.configuration?.status === "event"
        ? ` — ${escapeHtml(truncate(source.configuration.message ?? source.configuration.status, 70))}`
        : "";

    return `${statusMark(source)} <b>${escapeHtml(sourceLabel(source.id))}</b>: ${escapeHtml(runStats)}${configuration}${error}`;
  });

  return [
    "<b>Источники заявок</b>",
    `Собираются сейчас: ${collectableCount}; включены: ${activeSources.length}; отключены: ${disabledCount}; ok=${okCount}; waiting=${waitingCount}; error=${errorCount}; never=${neverCount}`,
    "collected = сколько источник увидел при последней проверке; sendable = что прямо сейчас может уйти в бот.",
    "",
    ...lines,
    activeSources.length > lines.length ? `\nПоказаны первые ${lines.length} из ${activeSources.length} активных источников.` : undefined
  ]
    .filter(Boolean)
    .join("\n");
}

function sourceAdminLine(source: SourceSummary, diagnostics?: AutoPostDiagnostics): string {
  const lastRun = formatSourceRunTime(source);
  const autopostStats = sourceAutoPostStats(source, diagnostics);
  const details = [
    `id=<code>${escapeHtml(source.id)}</code>`,
    `checked ${escapeHtml(lastRun)}`,
    `collected ${escapeHtml(formatCount(source.run.lastCollected))}`,
    `new ${escapeHtml(formatCount(source.run.lastImported))}`,
    `lead ${source.lastLeadAt ? escapeHtml(formatSourceLeadAge(source.lastLeadAt)) : "нет"}`,
    `qualified ${source.lastQualifiedLeadAt ? escapeHtml(formatSourceLeadAge(source.lastQualifiedLeadAt)) : "нет"}`,
    autopostStats ? escapeHtml(autopostStats) : undefined
  ].filter(Boolean).join(", ");
  const note =
    source.configuration?.status === "waiting"
      ? ` — ${escapeHtml(truncate(source.configuration.message ?? "нужна настройка", 90))}`
      : source.run.status === "error" && source.run.lastError
        ? ` — ${escapeHtml(truncate(source.run.lastError, 90))}`
        : "";

  return `• ${statusMark(source)} <b>${escapeHtml(sourceLabel(source.id))}</b>: ${details}${note}`;
}

function sourceSetupPriority(sourceId: string): number {
  const priorities: Record<string, number> = {
    "brave-search-retouch-jobs": 1,
    "firecrawl-search-retouch-jobs": 1,
    "upwork-photo-jobs": 2,
    "fiverr-photo-briefs": 2,
    "custom-retouch-feeds": 2,
    "threads-keyword-search": 3,
    "adzuna-photo-jobs": 4,
    "jooble-photo-jobs": 4,
    "superjob-retoucher-jobs": 4
  };

  return priorities[sourceId] ?? 9;
}

function sourceSetupCommand(sourceId: string): string | undefined {
  const commands: Record<string, string> = {
    "brave-search-retouch-jobs": "npm run search:validate -- --source brave",
    "firecrawl-search-retouch-jobs": "npm run search:validate -- --source firecrawl",
    "upwork-photo-jobs": "npm run feed:validate -- --source upwork",
    "fiverr-photo-briefs": "npm run feed:validate -- --source fiverr",
    "custom-retouch-feeds": "npm run feed:validate -- --source custom"
  };

  return commands[sourceId];
}

function sourceConfigureCommand(sourceId: string): string | undefined {
  const commands: Record<string, string> = {
    "brave-search-retouch-jobs": "npm run sources:configure -- --source brave",
    "firecrawl-search-retouch-jobs": "npm run sources:configure -- --source firecrawl",
    "upwork-photo-jobs": "npm run sources:configure -- --source upwork",
    "fiverr-photo-briefs": "npm run sources:configure -- --source fiverr",
    "custom-retouch-feeds": "npm run sources:configure -- --source custom",
    "threads-keyword-search": "npm run sources:configure -- --source threads",
    "adzuna-photo-jobs": "npm run sources:configure -- --source adzuna",
    "jooble-photo-jobs": "npm run sources:configure -- --source jooble",
    "superjob-retoucher-jobs": "npm run sources:configure -- --source superjob"
  };

  return commands[sourceId];
}

function sourceBridgeValidationCommand(sourceId: string): string | undefined {
  const commands: Record<string, string> = {
    "upwork-photo-jobs": "npm run ingest:validate -- --type email --file email-payload.json --strict",
    "fiverr-photo-briefs": "npm run ingest:validate -- --type email --file email-payload.json --strict",
    "custom-retouch-feeds": "npm run ingest:validate -- --type webhook --file payload.json --strict"
  };

  return commands[sourceId];
}

function sourceSetupNote(sourceId: string): string {
  const notes: Record<string, string> = {
    "brave-search-retouch-jobs":
      "Поисковый слой по свежим публичным страницам. Не заменяет аккаунты marketplace, но помогает находить direct lead/job pages.",
    "firecrawl-search-retouch-jobs":
      "Поисковый слой с web/news результатами. В автопост идут только результаты с известной датой публикации.",
    "upwork-photo-jobs":
      "Feed/email bridge для approved API, job-alert письма, Make/Zapier или другого разрешенного источника. Для РФ источник по умолчанию исключен из premium-автопоста.",
    "fiverr-photo-briefs":
      "Feed/email bridge для Briefs/email/automation. Публичной ленты заявок Fiverr нет, нужен свой feed или email-parser из аккаунтных уведомлений.",
    "custom-retouch-feeds":
      "Универсальный RSS/Atom/JSON/webhook слой для Google Alerts, email-parser, Make/Zapier, своих парсеров и небольших досок.",
    "threads-keyword-search":
      "Официальный Threads API. Нужен токен с threads_basic и threads_keyword_search.",
    "adzuna-photo-jobs": "Официальный Jobs API для вакансий photo retoucher/photo editor.",
    "jooble-photo-jobs": "Официальный REST API для вакансий photo retoucher/photo editor.",
    "superjob-retoucher-jobs": "Официальный SuperJob API для русскоязычных вакансий ретушера/обработки фото."
  };

  return notes[sourceId] ?? "Нужна настройка внешнего доступа перед сбором.";
}

function sourceNoApiFallback(sourceId: string): string | undefined {
  const fallbacks: Record<string, string> = {
    "brave-search-retouch-jobs":
      "Если не хотите платить за search API, оставьте Brave waiting и ведите найденные страницы через custom feed/email/webhook ingest.",
    "firecrawl-search-retouch-jobs":
      "Firecrawl тратит кредиты; для экономного пилота держите его выключенным и используйте custom feed/email/webhook ingest.",
    "upwork-photo-jobs":
      "Без API нельзя логиниться ботом в аккаунт. Дешевый вариант: job-alert email -> parser -> UPWORK_FEED_URLS или POST /admin/ingest/email. Источник остается premium-excluded для РФ.",
    "fiverr-photo-briefs":
      "Публичного API Briefs нет. Дешевый вариант: email/notification parser из аккаунта продавца -> FIVERR_BRIEFS_FEED_URLS или POST /admin/ingest/email.",
    "custom-retouch-feeds":
      "Это основной no-API путь: Make/Zapier/маленький scraper/ручной отбор пишет RSS/JSON или шлет POST /admin/ingest/leads.",
    "threads-keyword-search":
      "Без официального Threads token источник не включается; альтернативно переносите найденные посты через manual/custom feed.",
    "adzuna-photo-jobs":
      "Без ключей Adzuna источник не включается; альтернативно используйте Brave/custom feed или job-alert email.",
    "jooble-photo-jobs":
      "Без ключа Jooble источник не включается; альтернативно используйте Brave/custom feed или job-alert email.",
    "superjob-retoucher-jobs":
      "Без ключа SuperJob API источник не включается; RU no-key слой уже закрывают HH, Zarplata, Avito, GorodRabot, Rabota1000, Careerist."
  };

  return fallbacks[sourceId];
}

function formatRequiredEnv(source: SourceSummary): string {
  const env = source.configuration?.requiredEnv ?? [];
  return env.length ? env.map((name) => `<code>${escapeHtml(name)}</code>`).join(", ") : "см. сообщение источника";
}

function sourceSetupLine(source: SourceSummary): string {
  const configureCommand = sourceConfigureCommand(source.id);
  const command = sourceSetupCommand(source.id);
  const bridgeCommand = sourceBridgeValidationCommand(source.id);
  const message = source.configuration?.message ? ` ${escapeHtml(source.configuration.message)}` : "";
  const lines = [
    `• <b>${escapeHtml(sourceLabel(source.id))}</b>`,
    `  Переменные: ${formatRequiredEnv(source)}`,
    `  Что дает: ${escapeHtml(sourceSetupNote(source.id))}`,
    sourceNoApiFallback(source.id) ? `  Если нет API: ${escapeHtml(sourceNoApiFallback(source.id) ?? "")}` : undefined,
    configureCommand ? `  Настройка: <code>${escapeHtml(configureCommand)}</code>` : undefined,
    command ? `  Проверка: <code>${escapeHtml(command)}</code>` : undefined,
    bridgeCommand ? `  Bridge validate: <code>${escapeHtml(bridgeCommand)}</code> или <code>POST /admin/ingest/validate</code>` : undefined,
    message ? `  Сейчас:${message}` : undefined
  ];

  return lines.filter(Boolean).join("\n");
}

export function formatWaitingSourcesSetupMessage(sources: SourceSummary[], sourceId?: string): string {
  const setupSources = sources
    .filter((source) =>
      sourceId
        ? source.enabled && source.id === sourceId
        : source.enabled && source.configuration?.status === "waiting"
    )
    .sort((left, right) => sourceSetupPriority(left.id) - sourceSetupPriority(right.id) || sourceLabel(left.id).localeCompare(sourceLabel(right.id)));
  const filteredSource = sourceId ? sources.find((source) => source.id === sourceId) : undefined;

  return [
    "<b>Настройка жирных/waiting источников</b>",
    sourceId ? `Фильтр: <code>${escapeHtml(sourceId)}</code>` : undefined,
    setupSources.length
      ? sourceId
        ? `Источник: ${escapeHtml(sourceLabel(setupSources[0].id))}; статус настройки: ${escapeHtml(setupSources[0].configuration?.status ?? "unknown")}`
        : `Ждут внешние ключи или feed URL: ${setupSources.length}`
      : sourceId && filteredSource
        ? "Источник уже не waiting или отключен: проверьте статус ниже."
        : "Waiting-источников нет: все доступные источники либо собираются, либо отключены.",
    setupSources.length && !sourceId
      ? "Минимальные затраты: сначала custom/email/webhook feed-мосты. Brave можно подключать как дешевый search-слой; Firecrawl держать опциональным из-за кредитов."
      : undefined,
    "",
    setupSources.length
      ? setupSources.map(sourceSetupLine).join("\n\n")
      : sourceId && filteredSource
        ? sourceSetupLine(filteredSource)
        : undefined,
    setupSources.length
      ? [
          "<b>После настройки</b>",
          "1. Записать переменные в локальный <code>.env</code>.",
          "2. Прогнать validate-команду, если она указана.",
          "3. Проверить: <code>/fat_check</code>, <code>/source_admin</code> или <code>npm run sources:fat-check</code>.",
          "Ключи/feed URL жирных источников API перечитывает из <code>.env</code> без рестарта. Автосбор подхватит ready-источник на следующем market-цикле. Рестарт нужен только если менялись runtime-переменные самого бота."
        ].join("\n")
      : undefined
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatSourceAdminMessage(
  sources: SourceSummary[],
  runtimeDisabledSourceIds: string[],
  diagnostics?: AutoPostDiagnostics
): string {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const activeSources = sources.filter((source) => source.enabled);
  const runtimeDisabled = runtimeDisabledSourceIds.map((sourceId) => byId.get(sourceId)).filter(Boolean) as SourceSummary[];
  const waitingSources = activeSources.filter((source) => source.configuration?.status === "waiting");
  const errorSources = activeSources.filter((source) => source.run.status === "error");
  const configDisabledSources = sources.filter((source) => !source.enabled && !runtimeDisabledSourceIds.includes(source.id));
  const collectableCount = activeSources.filter((source) => source.collectable).length;
  const unknownRuntimeDisabled = runtimeDisabledSourceIds.filter((sourceId) => !byId.has(sourceId));

  return [
    "<b>Админка источников</b>",
    `Собираются сейчас: ${collectableCount}; включены: ${activeSources.length}; runtime-отключены: ${runtimeDisabledSourceIds.length}; ждут настройки: ${waitingSources.length}; ошибок: ${errorSources.length}`,
    "",
    "<b>Runtime-отключены</b>",
    runtimeDisabled.length ? runtimeDisabled.map((source) => sourceAdminLine(source, diagnostics)).join("\n") : "нет",
    unknownRuntimeDisabled.length
      ? `Неизвестные ID в runtime-блоклисте: ${unknownRuntimeDisabled.map((sourceId) => `<code>${escapeHtml(sourceId)}</code>`).join(", ")}`
      : undefined,
    "",
    "<b>Ждут ключи/feed URL</b>",
    waitingSources.length ? waitingSources.slice(0, 12).map((source) => sourceAdminLine(source, diagnostics)).join("\n") : "нет",
    waitingSources.length > 12 ? `Показаны первые 12 из ${waitingSources.length}.` : undefined,
    "",
    "<b>Ошибки</b>",
    errorSources.length ? errorSources.slice(0, 8).map((source) => sourceAdminLine(source, diagnostics)).join("\n") : "нет",
    errorSources.length > 8 ? `Показаны первые 8 из ${errorSources.length}.` : undefined,
    "",
    "<b>Отключены в конфиге/плане</b>",
    configDisabledSources.length ? configDisabledSources.slice(0, 8).map((source) => sourceAdminLine(source, diagnostics)).join("\n") : "нет",
    configDisabledSources.length > 8 ? `Показаны первые 8 из ${configDisabledSources.length}.` : undefined,
    "",
    "Команды: <code>/disable_source source-id</code> и <code>/enable_source source-id</code>."
  ]
    .filter(Boolean)
    .join("\n");
}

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

function fatRejectedSummary(diagnostics?: AutoPostDiagnostics, sourceIdFilter?: string): string | undefined {
  if (!diagnostics) {
    return undefined;
  }

  const reasonLabels: Array<[keyof AutoPostDiagnostics["rejectedByReasonSource"], string]> = [
    ["low_score", "low score"],
    ["excluded_source", "premium-excluded"],
    ["too_old", "старые"],
    ["unknown_date", "без даты"],
    ["status", "status"],
    ["off_topic", "off-topic"],
    ["invalid_date", "битая дата"]
  ];
  const parts = reasonLabels
    .map(([reason, label]) => {
      const count = Object.entries(diagnostics.rejectedByReasonSource[reason] ?? {})
        .filter(([sourceId]) => fatSourceIds.has(sourceId))
        .filter(([sourceId]) => !sourceIdFilter || sourceId === sourceIdFilter)
        .reduce((sum, [, value]) => sum + value, 0);

      return count > 0 ? `${label}: ${count}` : undefined;
    })
    .filter(Boolean);

  return parts.length ? `Отсечено fat: ${parts.join(", ")}` : undefined;
}

export function formatFatSourcesMessage(
  sources: SourceSummary[],
  diagnostics?: AutoPostDiagnostics,
  sourceIdFilter?: string
): string {
  const fatSources = sources
    .filter((source) => fatSourceIds.has(source.id))
    .filter((source) => !sourceIdFilter || source.id === sourceIdFilter)
    .sort((left, right) => sourceSetupPriority(left.id) - sourceSetupPriority(right.id) || sourceLabel(left.id).localeCompare(sourceLabel(right.id)));
  const waiting = fatSources.filter((source) => source.enabled && source.configuration?.status === "waiting");
  const ready = fatSources.filter((source) => source.enabled && source.configuration?.status !== "waiting" && source.configuration?.status !== "event");
  const errors = fatSources.filter((source) => source.enabled && source.run.status === "error");
  const disabled = fatSources.filter((source) => !source.enabled);

  return [
    "<b>Жирные источники</b>",
    sourceIdFilter ? `Фильтр: <code>${escapeHtml(sourceIdFilter)}</code>` : undefined,
    `Ready: ${ready.length}; waiting: ${waiting.length}; errors: ${errors.length}; disabled: ${disabled.length}`,
    diagnostics
      ? `Sendable сейчас: ${Object.entries(diagnostics.inventory.freshQualifiedSendableBySource ?? {})
          .filter(([sourceId]) => fatSourceIds.has(sourceId))
          .filter(([sourceId]) => !sourceIdFilter || sourceId === sourceIdFilter)
          .reduce((sum, [, count]) => sum + count, 0)}`
      : undefined,
    fatRejectedSummary(diagnostics, sourceIdFilter),
    "",
    fatSources.length ? fatSources.map((source) => sourceAdminLine(source, diagnostics)).join("\n") : "нет",
    "",
    "Настройка: <code>/setup_sources</code>. Проверка: <code>/fat_check</code> или <code>npm run sources:fat-check</code>."
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatSourceHealthAlert(event: { type: "error" | "recovered"; source: SourceSummary }): string {
  const source = event.source;
  const title = event.type === "error" ? "Источник заявок упал" : "Источник заявок восстановился";
  const mark = event.type === "error" ? "🔴" : "🟢";
  const details = [
    `Статус: ${source.run.status}`,
    `Проверка: ${formatSourceRunTime(source)}`,
    `Проверено в ленте: ${formatCount(source.run.lastCollected)}`,
    `Новых в базе: ${formatCount(source.run.lastImported)}`,
    `Обновлено старых: ${formatCount(source.run.lastUpdated)}`,
    `Последняя заявка: ${source.lastLeadAt ? formatSourceLeadAge(source.lastLeadAt) : "нет"}`,
    `Последняя подходящая: ${source.lastQualifiedLeadAt ? formatSourceLeadAge(source.lastQualifiedLeadAt) : "нет"}`,
    "В Telegram уходят только свежие неотправленные заявки, прошедшие фильтр ретуши/фотообработки.",
    source.run.lastError ? `Ошибка: ${source.run.lastError}` : undefined
  ].filter((line): line is string => Boolean(line));

  return [
    `<b>${title}</b>`,
    `${mark} <b>${escapeHtml(sourceLabel(source.id))}</b>`,
    "",
    ...details.map((line) => escapeHtml(line))
  ].join("\n");
}
