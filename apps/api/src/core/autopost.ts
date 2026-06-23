import type { Lead } from "../types.js";

export type AutoPostRejectReason =
  | "demo"
  | "status"
  | "excluded_source"
  | "unknown_date"
  | "invalid_date"
  | "too_old"
  | "low_score"
  | "off_topic";

export interface AutoPostDiagnosticsOptions {
  minScore: number;
  includeDemo: boolean;
  includeUnknownDates: boolean;
  maxAgeHours: number;
  sampleLimit: number;
  nowMs?: number;
  inventoryLeads?: Lead[];
  excludedSourceIds?: Set<string>;
}

export interface AutoPostPreviewOptions {
  minScore: number;
  includeDemo: boolean;
  includeUnknownDates: boolean;
  maxAgeHours: number;
  limit: number;
  sourceId?: string;
  unannounced?: boolean;
  nowMs?: number;
  excludedSourceIds?: Set<string>;
}

function sourceCounts(items: Array<{ sourceId: string }>): Record<string, number> {
  return items.reduce<Record<string, number>>((counts, item) => {
    counts[item.sourceId] = (counts[item.sourceId] ?? 0) + 1;
    return counts;
  }, {});
}

function rejectCounts(items: Array<{ reason: AutoPostRejectReason }>): Record<AutoPostRejectReason, number> {
  return items.reduce<Record<AutoPostRejectReason, number>>(
    (counts, item) => {
      counts[item.reason] += 1;
      return counts;
    },
    {
      demo: 0,
      status: 0,
      excluded_source: 0,
      unknown_date: 0,
      invalid_date: 0,
      too_old: 0,
      low_score: 0,
      off_topic: 0
    }
  );
}

function emptyReasonBuckets<T>(): Record<AutoPostRejectReason, T[]> {
  return {
    demo: [],
    status: [],
    excluded_source: [],
    unknown_date: [],
    invalid_date: [],
    too_old: [],
    low_score: [],
    off_topic: []
  };
}

function sourceCountsByReason(
  items: Array<{ reason: AutoPostRejectReason; lead: Pick<Lead, "sourceId"> }>
): Record<AutoPostRejectReason, Record<string, number>> {
  const grouped = emptyReasonBuckets<Pick<Lead, "sourceId">>();

  for (const item of items) {
    grouped[item.reason].push(item.lead);
  }

  return {
    demo: sourceCounts(grouped.demo),
    status: sourceCounts(grouped.status),
    excluded_source: sourceCounts(grouped.excluded_source),
    unknown_date: sourceCounts(grouped.unknown_date),
    invalid_date: sourceCounts(grouped.invalid_date),
    too_old: sourceCounts(grouped.too_old),
    low_score: sourceCounts(grouped.low_score),
    off_topic: sourceCounts(grouped.off_topic)
  };
}

function leadPreview(lead: Pick<Lead, "id" | "sourceId" | "postedAt" | "score" | "title">) {
  return {
    id: lead.id,
    sourceId: lead.sourceId,
    postedAt: lead.postedAt,
    score: lead.score,
    title: lead.title
  };
}

function statusCounts(items: Lead[]): Record<Lead["status"], number> {
  return items.reduce<Record<Lead["status"], number>>(
    (counts, item) => {
      counts[item.status] += 1;
      return counts;
    },
    {
      new: 0,
      triaged: 0,
      claimed: 0,
      rejected: 0,
      archived: 0
    }
  );
}

function isAnnouncementReservationActive(lead: Lead, nowMs: number): boolean {
  if (!lead.announcementReservedUntil) {
    return false;
  }

  const reservedUntil = Date.parse(lead.announcementReservedUntil);
  return Number.isFinite(reservedUntil) && reservedUntil > nowMs;
}

function isInventoryFresh(lead: Lead, options: AutoPostDiagnosticsOptions, newestAllowedAt: number): boolean {
  if (!options.includeDemo && lead.sourceId === "demo-feed") {
    return false;
  }

  if (!options.includeUnknownDates && lead.metadata?.postedAtKnown === false) {
    return false;
  }

  const postedAt = Date.parse(lead.postedAt);
  return Number.isFinite(postedAt) && postedAt >= newestAllowedAt;
}

function isSourceExcluded(lead: Pick<Lead, "sourceId">, options: Pick<AutoPostDiagnosticsOptions, "excludedSourceIds">): boolean {
  return options.excludedSourceIds?.has(lead.sourceId) ?? false;
}

function autoPostText(lead: Pick<Lead, "title" | "body" | "normalizedText">): string {
  return `${lead.title}\n${lead.body}\n${lead.normalizedText}`.toLowerCase();
}

function hasAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

const directRetouchPatterns = [
  /\b(?:photo|digital|senior|junior|lead|freelance)?\s*retouch(?:er|ers|ing)?\b/i,
  /\bskin\s+retouch(?:ing)?\b/i,
  /\bretouching\b/i,
  /ретуш[ьеёа-я-]*/i,
  /ретуш[её]р[а-я-]*/i
];

const directPhotoEditingPatterns = [
  /\bphoto\s+(?:editing|editor|enhancement|restoration|cleanup|retouching)\b/i,
  /\b(?:edit|editing|enhance|restore|cleanup|clean up)\s+(?:my\s+|the\s+|family\s+|product\s+|wedding\s+)?photos?\b/i,
  /\b(?:product|wedding|family|portrait|event|real estate|ecommerce|ghost mannequin|skin tone)\s+photo/i,
  /\bghost\s+mannequin\b/i,
  /\bbackground\s+(?:removal|cleanup|clean-up|blending)\b/i,
  /\bremove\s+(?:person|people|object|backgrounds?|blemish|glare|reflection|dust|scratches?)\b/i,
  /\bcolor\s+(?:correction|matching|grading)\b[\s\S]{0,80}\bphotos?\b/i,
  /\bphotos?\b[\s\S]{0,80}\bcolor\s+(?:correction|matching|grading)\b/i,
  /(?:обработ(?:ать|ка|ку|ке|кой)?|улучшить|восстановить)\s+(?:\d+\s+)?фот/i,
  /(?:удалить|убрать)\s+(?:фон|блик|блики|засветк|человека|объект)/i,
  /цветокоррекц/i,
  /фотографи[ияй][\s\S]{0,90}(?:обработ|фон|блик|засвет|цвет|шаблон)/i
];

const titleHardNoisePatterns = [
  /\b(?:video|reels?|shorts?|youtube thumbnail|thumbnail|after effects|motion graphics?)\b/i,
  /\b(?:data entry|spreadsheet|excel|virtual assistant|social media management|affiliate marketers?|campaign)\b/i,
  /\b(?:opencart|malware|automation developer|backend|django|api|shopify|squarespace)\b/i,
  /\b(?:photographer|photojournalist|photography needed|product photography|photo shoot|photoshoot)\b/i,
  /(?:видео|монтаж[её]р|монтаж коротких видео|after effects|хромакей|кеинг|трекинг|шейпинг)/i,
  /(?:фотограф|фотокорреспондент|фотосесс|съ[её]мк|съемк|видеограф|вокал|презентац|инфографик|карточк[аи] товара|маркетплейс)/i
];

const bodyHardNoisePatterns = [
  /\b(?:footage|clips?|subtitles?|audio|h\.?264|4k\s+cinematic|transitions|visual effects)\b/i,
  /\b(?:spreadsheet|excel template|product descriptions?|image url|data entry|seller account|plan of action)\b/i,
  /\b(?:social media management|instagram posts?|affiliate marketers?|virtual assistant|campaign)\b/i,
  /\b(?:malware|backend|api integration|django|shopify|squarespace)\b/i,
  /(?:футаж|видеоролик|субтитр|аудио|озвучк|хромакей|\.aep|монтаж разговорных видео)/i,
  /(?:нужен фотограф|требуется фотограф|фотограф на съ[её]м|репортажная съ[её]м|фотокорреспондент|видеограф|вокалист)/i
];

const premiumRoleNoisePatterns = [
  /(?:копировальн|фото\s+на\s+документ|при[её]м\s+заказов\s+в\s+печать)/i,
  /(?:детск(?:ий|ом|ого)?\s+центр|гост(?:ей|ям)\s+центр)/i,
  /(?:работа\s+не\s+удален|не\s+удаленн(?:ая|ую|ой)?\s+работа|не\s+удал[её]нно|только\s+офис|в\s+офисе?)/i,
  /(?:помощник\s+фотографа|помогать\s+фотографу|на\s+съ[её]мках|фотографировать)/i,
  /(?:портретн|предметн)[а-я-]*\s+фотограф\s*[-/]\s*ретуш[её]р/i,
  /фотограф\s*[-/]\s*ретуш[её]р/i,
  /портфолио[\s\S]{0,100}предметн[а-я\s-]{0,60}съ[её]мк/i,
  /адрес[а-я\s,]{0,100}где\s+проходят\s+съ[её]мк/i
];

const titleMixedVideoPattern = /\b(?:video|reels?|clips?|short-form|youtube|thumbnail)\b|(?:видео|ролик|монтаж)/i;
const bodyVideoWorkPattern =
  /\b(?:footage|clips?|reels?|short-form|subtitles?|audio|h\.?264|4k\s+cinematic|transitions|visual effects|motion graphics)\b|(?:футаж|видеоролик|субтитр|аудио|монтаж)/i;
const aiRoleNoisePattern =
  /\bai[-\s]?(?:retoucher|visualizer|creator|designer)\b|(?:ai|ии)[-\s]?(?:ретуш[её]р|визуализатор|дизайнер|креатор)/i;
const aiRetouchContextPattern =
  /\b(?:photos?|images?|pictures?|portrait|skin|product|ecommerce)\b|(?:фото|фотограф|изображ|картин|портрет|кожа|предмет|каталог)/i;
const aiStoryboardNoisePattern =
  /(?:ai|ии|нейросет|генераци[яи]\s+изображ|генеративн)[\s\S]{0,140}(?:раскадровк|мудборд|брендбук|рекламн(?:ый|ые|ых)\s+ролик|описани[ея]\s+кадр|сцен[аы])|(?:раскадровк|мудборд|брендбук|рекламн(?:ый|ые|ых)\s+ролик|описани[ея]\s+кадр|сцен[аы])[\s\S]{0,140}(?:ai|ии|нейросет|генераци[яи]\s+изображ|генеративн)/i;
const mediaLicensingPhotoEditorPattern =
  /\b(?:identify|source|select|license|curate)\b[\s\S]{0,100}\b(?:images?|photos?|video|media|assets?)\b|\blicens(?:e|ing)\b[\s\S]{0,80}\b(?:images?|photos?|video|media|assets?)\b/i;
const genericGraphicCompositionPattern =
  /(?:фотошоп|photoshop)[\s\S]{0,80}(?:сделать|создать)\s+(?:аналогичн[а-я-]*\s+)?картинк|(?:сделать|создать)\s+(?:аналогичн[а-я-]*\s+)?картинк[\s\S]{0,120}(?:наложить|добавить\s+(?:элемент|значок)|градиент)/i;
const alwaysHardNoisePatterns = [
  /\b(?:windows\s+installer|portable\s+exe|source\s+code|codebase|model\s+training|ai\s+libraries?|desktop\s+tool)\b/i,
  /\bpassport\s+photo\s+cropper\b/i,
  /(?:акрилов(?:ых|ый|ые)?\s+брелк|лазерн(?:ая|ой|ую)?\s+резк|уф[-\s]?печат|cut_line|bleed|векторн(?:ый|ого|ые)?\s+контур|макет[а-я\s-]{0,80}(?:фабрик|производств|печати|резк))/i,
  /(?:замен[ауы] лица|лицо одного человека|тело\/поз|неск(?:олько)?\s+референсов|журнальн(?:ая|ую|ой)\s+обложк|название журнала|папарацци|таблоид)/i
];

export function isAutoPostQualifiedLead(lead: Pick<Lead, "title" | "body" | "normalizedText" | "tags">): boolean {
  const text = autoPostText(lead);
  const title = lead.title.toLowerCase();
  const hasDirectRetouch = hasAny(text, directRetouchPatterns);
  const hasPhotoEditing = hasDirectRetouch || hasAny(text, directPhotoEditingPatterns);

  if (!hasPhotoEditing) {
    return false;
  }

  const titleHasDirectRetouch = hasAny(title, directRetouchPatterns);
  const titleHasPhotoEditing = titleHasDirectRetouch || hasAny(title, directPhotoEditingPatterns);

  if (hasAny(title, titleHardNoisePatterns) && !titleHasDirectRetouch && !titleHasPhotoEditing) {
    return false;
  }

  if (hasAny(text, bodyHardNoisePatterns) && !hasDirectRetouch) {
    return false;
  }

  if (hasAny(text, premiumRoleNoisePatterns)) {
    return false;
  }

  if (titleMixedVideoPattern.test(title) || bodyVideoWorkPattern.test(text)) {
    return false;
  }

  const hasAiAssistedRetouchContext =
    (hasDirectRetouch && aiRetouchContextPattern.test(text)) || hasAny(text, directPhotoEditingPatterns);

  if (aiRoleNoisePattern.test(text) && !hasAiAssistedRetouchContext) {
    return false;
  }

  if (aiStoryboardNoisePattern.test(text)) {
    return false;
  }

  if (mediaLicensingPhotoEditorPattern.test(text) && !hasDirectRetouch) {
    return false;
  }

  if (genericGraphicCompositionPattern.test(text) && !hasDirectRetouch) {
    return false;
  }

  if (hasAny(text, alwaysHardNoisePatterns)) {
    return false;
  }

  return true;
}

export function buildAutoPostDiagnostics(unannounced: Lead[], options: AutoPostDiagnosticsOptions) {
  const maxAgeHours = Math.max(options.maxAgeHours, 1);
  const sampleLimit = Math.max(Math.min(options.sampleLimit, 20), 0);
  const nowMs = options.nowMs ?? Date.now();
  const newestAllowedAt = nowMs - maxAgeHours * 60 * 60 * 1000;
  const rejected: Array<{
    reason: AutoPostRejectReason;
    lead: ReturnType<typeof leadPreview>;
  }> = [];
  const candidates = [];
  const inventoryLeads = options.inventoryLeads ?? unannounced;
  const freshInventory = inventoryLeads
    .filter((lead) => isInventoryFresh(lead, options, newestAllowedAt))
    .sort((left, right) => Date.parse(right.postedAt) - Date.parse(left.postedAt));
  const freshAnnounced = freshInventory.filter((lead) => Boolean(lead.announcedAt));
  const freshReserved = freshInventory.filter(
    (lead) => !lead.announcedAt && isAnnouncementReservationActive(lead, nowMs)
  );
  const freshUnannounced = freshInventory.filter(
    (lead) => !lead.announcedAt && !isAnnouncementReservationActive(lead, nowMs)
  );
  const freshQualified = freshInventory.filter(
    (lead) => !isSourceExcluded(lead, options) && lead.score >= options.minScore && isAutoPostQualifiedLead(lead)
  );
  const freshQualifiedAnnounced = freshQualified.filter((lead) => Boolean(lead.announcedAt));
  const freshQualifiedReserved = freshQualified.filter(
    (lead) => !lead.announcedAt && isAnnouncementReservationActive(lead, nowMs)
  );
  const freshQualifiedUnannounced = freshQualified.filter(
    (lead) => !lead.announcedAt && !isAnnouncementReservationActive(lead, nowMs)
  );
  const freshQualifiedSendable = freshQualifiedUnannounced.filter((lead) => lead.status === "new");

  for (const lead of unannounced) {
    const postedAt = Date.parse(lead.postedAt);
    let reason: AutoPostRejectReason | undefined;

    if (!options.includeDemo && lead.sourceId === "demo-feed") {
      reason = "demo";
    } else if (lead.status !== "new") {
      reason = "status";
    } else if (isSourceExcluded(lead, options)) {
      reason = "excluded_source";
    } else if (!options.includeUnknownDates && lead.metadata?.postedAtKnown === false) {
      reason = "unknown_date";
    } else if (Number.isNaN(postedAt)) {
      reason = "invalid_date";
    } else if (postedAt < newestAllowedAt) {
      reason = "too_old";
    } else if (lead.score < options.minScore) {
      reason = "low_score";
    } else if (!isAutoPostQualifiedLead(lead)) {
      reason = "off_topic";
    }

    if (reason) {
      rejected.push({ reason, lead: leadPreview(lead) });
    } else {
      candidates.push(lead);
    }
  }

  return {
    filters: {
      minScore: options.minScore,
      includeDemo: options.includeDemo,
      includeUnknownDates: options.includeUnknownDates,
      maxAgeHours,
      status: "new"
    },
    totals: {
      unannounced: unannounced.length,
      candidates: candidates.length,
      rejected: rejected.length,
      rejectedByReason: rejectCounts(rejected)
    },
    candidatesBySource: sourceCounts(candidates),
    rejectedBySource: sourceCounts(rejected.map((item) => item.lead)),
    rejectedByReasonSource: sourceCountsByReason(rejected),
    candidatePreview: candidates.slice(0, sampleLimit).map(leadPreview),
    rejectedPreview: rejected.slice(0, sampleLimit),
    rejectedPreviewByReason: {
      demo: rejected.filter((item) => item.reason === "demo").slice(0, sampleLimit),
      status: rejected.filter((item) => item.reason === "status").slice(0, sampleLimit),
      excluded_source: rejected.filter((item) => item.reason === "excluded_source").slice(0, sampleLimit),
      unknown_date: rejected.filter((item) => item.reason === "unknown_date").slice(0, sampleLimit),
      invalid_date: rejected.filter((item) => item.reason === "invalid_date").slice(0, sampleLimit),
      too_old: rejected.filter((item) => item.reason === "too_old").slice(0, sampleLimit),
      low_score: rejected.filter((item) => item.reason === "low_score").slice(0, sampleLimit),
      off_topic: rejected.filter((item) => item.reason === "off_topic").slice(0, sampleLimit)
    },
    inventory: {
      total: inventoryLeads.length,
      fresh: freshInventory.length,
      freshUnannounced: freshUnannounced.length,
      freshAnnounced: freshAnnounced.length,
      freshReserved: freshReserved.length,
      freshByStatus: statusCounts(freshInventory),
      freshBySource: sourceCounts(freshInventory),
      freshUnannouncedBySource: sourceCounts(freshUnannounced),
      freshAnnouncedBySource: sourceCounts(freshAnnounced),
      freshReservedBySource: sourceCounts(freshReserved),
      freshPreview: freshInventory.slice(0, sampleLimit).map(leadPreview),
      freshQualified: freshQualified.length,
      freshQualifiedUnannounced: freshQualifiedUnannounced.length,
      freshQualifiedAnnounced: freshQualifiedAnnounced.length,
      freshQualifiedReserved: freshQualifiedReserved.length,
      freshQualifiedSendable: freshQualifiedSendable.length,
      freshQualifiedByStatus: statusCounts(freshQualified),
      freshQualifiedBySource: sourceCounts(freshQualified),
      freshQualifiedUnannouncedBySource: sourceCounts(freshQualifiedUnannounced),
      freshQualifiedAnnouncedBySource: sourceCounts(freshQualifiedAnnounced),
      freshQualifiedReservedBySource: sourceCounts(freshQualifiedReserved),
      freshQualifiedSendableBySource: sourceCounts(freshQualifiedSendable),
      freshQualifiedPreview: freshQualified.slice(0, sampleLimit).map(leadPreview)
    }
  };
}

export function buildAutoPostPreview(leads: Lead[], options: AutoPostPreviewOptions) {
  const maxAgeHours = Math.max(options.maxAgeHours, 1);
  const limit = Math.max(Math.min(options.limit, 100), 1);
  const nowMs = options.nowMs ?? Date.now();
  const newestAllowedAt = nowMs - maxAgeHours * 60 * 60 * 1000;
  const items = leads
    .filter((lead) => lead.status === "new")
    .filter((lead) => lead.score >= options.minScore)
    .filter((lead) => !options.sourceId || lead.sourceId === options.sourceId)
    .filter((lead) => !options.excludedSourceIds?.has(lead.sourceId))
    .filter((lead) => options.includeDemo || lead.sourceId !== "demo-feed")
    .filter((lead) => options.includeUnknownDates || lead.metadata?.postedAtKnown !== false)
    .filter((lead) => {
      const postedAt = Date.parse(lead.postedAt);
      return Number.isFinite(postedAt) && postedAt >= newestAllowedAt;
    })
    .filter((lead) => isAutoPostQualifiedLead(lead))
    .filter((lead) => !options.unannounced || !lead.announcedAt)
    .sort((left, right) => Date.parse(right.postedAt) - Date.parse(left.postedAt));

  return {
    filters: {
      status: "new",
      minScore: options.minScore,
      includeDemo: options.includeDemo,
      includeUnknownDates: options.includeUnknownDates,
      maxAgeHours,
      sourceId: options.sourceId ?? null,
      unannounced: Boolean(options.unannounced)
    },
    total: items.length,
    sourceCounts: sourceCounts(items),
    items: items.slice(0, limit)
  };
}
