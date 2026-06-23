import { buildAutoPostDiagnostics, isAutoPostQualifiedLead } from "./autopost.js";
import { LeadStore } from "../storage/leadStore.js";
import type { Lead, RawLead } from "../types.js";

export interface IngestValidationOptions {
  minScore: number;
  includeDemo?: boolean;
  includeUnknownDates: boolean;
  maxAgeHours: number;
  sampleLimit?: number;
}

export interface IngestValidationItem {
  id: string;
  sourceId: string;
  title: string;
  url?: string;
  postedAt: string;
  score: number;
  qualified: boolean;
  sendable: boolean;
  postedAtKnown: boolean;
}

export function buildIngestValidation(rawLeads: RawLead[], options: IngestValidationOptions) {
  const store = new LeadStore();
  const leads = store.upsertRaw(rawLeads);
  const diagnostics = buildAutoPostDiagnostics(store.list({ unannounced: true, minScore: 0 }), {
    minScore: options.minScore,
    includeDemo: options.includeDemo ?? false,
    includeUnknownDates: options.includeUnknownDates,
    maxAgeHours: options.maxAgeHours,
    sampleLimit: options.sampleLimit ?? 10,
    inventoryLeads: store.list({ minScore: 0 })
  });
  const sendableIds = new Set(diagnostics.candidatePreview.map((lead) => lead.id));
  const items = leads.map((lead): IngestValidationItem => leadValidationItem(lead, options.minScore, sendableIds));

  return {
    normalized: rawLeads.length,
    total: leads.length,
    sendable: diagnostics.totals.candidates,
    rejected: diagnostics.totals.rejected,
    fresh: diagnostics.inventory.fresh,
    freshQualified: diagnostics.inventory.freshQualified,
    rejectedByReason: diagnostics.totals.rejectedByReason,
    items,
    rejectedPreview: diagnostics.rejectedPreview
  };
}

function leadValidationItem(lead: Lead, minScore: number, sendableIds: Set<string>): IngestValidationItem {
  return {
    id: lead.id,
    sourceId: lead.sourceId,
    title: lead.title,
    url: lead.url,
    postedAt: lead.postedAt,
    score: lead.score,
    qualified: lead.score >= minScore && isAutoPostQualifiedLead(lead),
    sendable: sendableIds.has(lead.id),
    postedAtKnown: lead.metadata?.postedAtKnown !== false
  };
}
