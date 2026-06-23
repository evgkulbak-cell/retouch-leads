export type LeadLanguage = "ru" | "en" | "mixed" | "unknown";

export type LeadStatus = "new" | "triaged" | "claimed" | "rejected" | "archived";

export type SourceKind =
  | "official_api"
  | "telegram"
  | "marketplace"
  | "manual"
  | "watchlist";

export interface RawLead {
  sourceId: string;
  externalId: string;
  title: string;
  body: string;
  url?: string;
  author?: string;
  budget?: string;
  currency?: string;
  deadline?: string;
  postedAt: string;
  fetchedAt?: string;
  languageHint?: LeadLanguage;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface AnnouncementDelivery {
  channel: "telegram";
  destinationKey: string;
  destinationLabel: string;
  messageId?: string;
  deliveredAt: string;
}

export interface Lead extends RawLead {
  id: string;
  dedupeKey: string;
  normalizedText: string;
  language: LeadLanguage;
  status: LeadStatus;
  score: number;
  scoreReasons: string[];
  tags: string[];
  claimedBy?: string;
  claimedAt?: string;
  announcedAt?: string;
  announcementDeliveries?: AnnouncementDelivery[];
  announcementReservedUntil?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SourceDescriptor {
  id: string;
  title: string;
  kind: SourceKind;
  languages: LeadLanguage[];
  enabled: boolean;
  method: string;
  notes: string;
}

export type SourceConfigurationStatus = "ready" | "waiting" | "event";

export interface SourceConfigurationSummary {
  status: SourceConfigurationStatus;
  message?: string;
  requiredEnv?: string[];
}

export type SourceRunStatus = "never" | "ok" | "error";

export interface SourceRunSummary {
  status: SourceRunStatus;
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  lastCollected?: number;
  lastImported?: number;
  lastUpdated?: number;
  lastDurationMs?: number;
  lastError?: string;
}

export interface SourceSummary extends SourceDescriptor {
  collectable: boolean;
  leadCount: number;
  lastLeadAt?: string;
  lastQualifiedLeadAt?: string;
  configuration?: SourceConfigurationSummary;
  run: SourceRunSummary;
}

export interface LeadFilters {
  status?: LeadStatus;
  sourceId?: string;
  language?: LeadLanguage;
  minScore?: number;
  search?: string;
  tag?: string;
  unannounced?: boolean;
}
