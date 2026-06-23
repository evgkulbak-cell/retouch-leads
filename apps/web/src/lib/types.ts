export type LeadLanguage = "ru" | "en" | "mixed" | "unknown";
export type LeadStatus = "new" | "triaged" | "claimed" | "rejected" | "archived";

export interface Lead {
  id: string;
  sourceId: string;
  externalId: string;
  title: string;
  body: string;
  url?: string;
  author?: string;
  budget?: string;
  deadline?: string;
  postedAt: string;
  language: LeadLanguage;
  status: LeadStatus;
  score: number;
  scoreReasons: string[];
  tags: string[];
  claimedBy?: string;
  claimedAt?: string;
  announcedAt?: string;
}

export interface SourceSummary {
  id: string;
  title: string;
  kind: string;
  languages: LeadLanguage[];
  enabled: boolean;
  collectable: boolean;
  method: string;
  notes: string;
  leadCount: number;
  lastLeadAt?: string;
  lastQualifiedLeadAt?: string;
  run: {
    status: "never" | "ok" | "error";
    lastCheckedAt?: string;
    lastSuccessAt?: string;
    lastCollected?: number;
    lastImported?: number;
    lastUpdated?: number;
    lastDurationMs?: number;
    lastError?: string;
  };
}

export interface LeadFilters {
  search: string;
  status: "all" | LeadStatus;
  language: "all" | LeadLanguage;
  sourceId: "all" | string;
  minScore: number;
}
