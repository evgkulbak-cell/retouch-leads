export type LeadStatus = "new" | "triaged" | "claimed" | "rejected" | "archived";

export interface AnnouncementDelivery {
  channel: "telegram";
  destinationKey: string;
  destinationLabel: string;
  messageId?: string;
  deliveredAt: string;
}

export interface Lead {
  id: string;
  sourceId: string;
  title: string;
  body: string;
  url?: string;
  author?: string;
  budget?: string;
  deadline?: string;
  postedAt: string;
  language: "ru" | "en" | "mixed" | "unknown";
  status: LeadStatus;
  score: number;
  scoreReasons: string[];
  tags: string[];
  metadata?: Record<string, string | number | boolean | null>;
  claimedBy?: string;
  claimedAt?: string;
  announcedAt?: string;
  announcementDeliveries?: AnnouncementDelivery[];
  announcementReservedUntil?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    text?: string;
    chat: {
      id: number;
      type: string;
    };
    from?: {
      id: number;
      first_name?: string;
      username?: string;
    };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: {
      id: number;
      first_name?: string;
      username?: string;
    };
    message?: {
      message_id: number;
      chat: {
        id: number;
        type?: string;
      };
    };
  };
}

export interface SourceRunSummary {
  status: "never" | "ok" | "error";
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  lastCollected?: number;
  lastImported?: number;
  lastUpdated?: number;
  lastDurationMs?: number;
  lastError?: string;
}

export interface SourceConfigurationSummary {
  status: "ready" | "waiting" | "event";
  message?: string;
  requiredEnv?: string[];
}

export interface SourceSummary {
  id: string;
  title: string;
  kind: string;
  languages: Array<Lead["language"]>;
  enabled: boolean;
  collectable: boolean;
  method: string;
  notes: string;
  leadCount: number;
  lastLeadAt?: string;
  lastQualifiedLeadAt?: string;
  configuration?: SourceConfigurationSummary;
  run: SourceRunSummary;
}

export interface CollectionSourceResult {
  sourceId: string;
  collected: number;
  imported: number;
  updated: number;
  durationMs: number;
  error?: string;
}

export interface CollectionResult {
  collected: number;
  imported: number;
  updated: number;
  skipped?: boolean;
  reason?: string;
  sourceId?: string;
  results: CollectionSourceResult[];
}

export interface AutoPostPreview {
  filters: {
    status: "new";
    minScore: number;
    includeDemo: boolean;
    includeUnknownDates: boolean;
    maxAgeHours: number;
    sourceId: string | null;
    unannounced?: boolean;
  };
  total: number;
  sourceCounts: Record<string, number>;
  items: Lead[];
}

export interface FeedbackReviewQueue {
  filters: {
    limit: number;
    minScore: number;
    includeDemo: boolean;
    includeUnknownDates: boolean;
    maxAgeHours: number;
  };
  total: number;
  items: Array<{
    lead: Lead;
    announcedAt: string;
  }>;
}

export type AutoPostRejectReason =
  | "demo"
  | "status"
  | "excluded_source"
  | "unknown_date"
  | "invalid_date"
  | "too_old"
  | "low_score"
  | "off_topic";

export interface AutoPostLeadPreview {
  id: string;
  sourceId: string;
  postedAt: string;
  score: number;
  title: string;
}

export interface AutoPostDiagnostics {
  filters: {
    minScore: number;
    includeDemo: boolean;
    includeUnknownDates: boolean;
    maxAgeHours: number;
    status: "new";
  };
  totals: {
    unannounced: number;
    candidates: number;
    rejected: number;
    rejectedByReason: Record<AutoPostRejectReason, number>;
  };
  candidatesBySource: Record<string, number>;
  rejectedBySource: Record<string, number>;
  rejectedByReasonSource: Record<AutoPostRejectReason, Record<string, number>>;
  candidatePreview: AutoPostLeadPreview[];
  rejectedPreview: Array<{
    reason: AutoPostRejectReason;
    lead: AutoPostLeadPreview;
  }>;
  rejectedPreviewByReason: Record<
    AutoPostRejectReason,
    Array<{
      reason: AutoPostRejectReason;
      lead: AutoPostLeadPreview;
    }>
  >;
  inventory: {
    total: number;
    fresh: number;
    freshUnannounced: number;
    freshAnnounced: number;
    freshReserved: number;
    freshByStatus: Record<LeadStatus, number>;
    freshBySource: Record<string, number>;
    freshUnannouncedBySource: Record<string, number>;
    freshAnnouncedBySource: Record<string, number>;
    freshReservedBySource: Record<string, number>;
    freshPreview: AutoPostLeadPreview[];
    freshQualified: number;
    freshQualifiedUnannounced: number;
    freshQualifiedAnnounced: number;
    freshQualifiedReserved: number;
    freshQualifiedSendable: number;
    freshQualifiedByStatus: Record<LeadStatus, number>;
    freshQualifiedBySource: Record<string, number>;
    freshQualifiedUnannouncedBySource: Record<string, number>;
    freshQualifiedAnnouncedBySource: Record<string, number>;
    freshQualifiedReservedBySource: Record<string, number>;
    freshQualifiedSendableBySource: Record<string, number>;
    freshQualifiedPreview: AutoPostLeadPreview[];
  };
}
