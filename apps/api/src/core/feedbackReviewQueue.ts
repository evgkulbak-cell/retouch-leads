import type { Lead } from "../types.js";
import { isAutoPostQualifiedLead } from "./autopost.js";

export type FeedbackReviewEvent = {
  leadId?: string;
  action?: string;
};

export type FeedbackReviewQueueItem = {
  lead: Lead;
  announcedAt: string;
};

export type FeedbackReviewQueue = {
  total: number;
  items: FeedbackReviewQueueItem[];
};

export type FeedbackReviewQueueOptions = {
  limit: number;
  minScore: number;
  includeDemo: boolean;
  includeUnknownDates: boolean;
  maxAgeHours: number;
  excludedSourceIds?: Set<string>;
  nowMs?: number;
};

function timestampMs(value: string | undefined): number {
  const ms = Date.parse(value ?? "");
  return Number.isFinite(ms) ? ms : 0;
}

export function latestAnnouncementMs(lead: Pick<Lead, "announcedAt" | "announcementDeliveries">): number {
  return Math.max(
    timestampMs(lead.announcedAt),
    ...(lead.announcementDeliveries ?? []).map((delivery) => timestampMs(delivery.deliveredAt))
  );
}

export function buildFeedbackReviewQueue(
  leads: Lead[],
  events: FeedbackReviewEvent[],
  options: FeedbackReviewQueueOptions
): FeedbackReviewQueue {
  const limit = Math.max(Math.min(options.limit, 50), 0);
  const maxAgeHours = Math.max(options.maxAgeHours, 1);
  const newestAllowedAt = (options.nowMs ?? Date.now()) - maxAgeHours * 60 * 60 * 1000;
  const reviewedLeadIds = new Set(events.map((event) => event.leadId).filter(Boolean) as string[]);
  const candidates = leads
    .map((lead) => ({ lead, announcedMs: latestAnnouncementMs(lead) }))
    .filter(({ lead, announcedMs }) => {
      if (announcedMs <= 0 || reviewedLeadIds.has(lead.id)) {
        return false;
      }

      if (lead.status === "rejected" || lead.status === "archived") {
        return false;
      }

      if (!options.includeDemo && lead.sourceId === "demo-feed") {
        return false;
      }

      if (options.excludedSourceIds?.has(lead.sourceId)) {
        return false;
      }

      if (!options.includeUnknownDates && lead.metadata?.postedAtKnown === false) {
        return false;
      }

      const postedAt = Date.parse(lead.postedAt);

      return (
        Number.isFinite(postedAt) &&
        postedAt >= newestAllowedAt &&
        lead.score >= options.minScore &&
        isAutoPostQualifiedLead(lead)
      );
    })
    .sort((left, right) => right.announcedMs - left.announcedMs || right.lead.score - left.lead.score);

  return {
    total: candidates.length,
    items: candidates.slice(0, limit).map(({ lead, announcedMs }) => ({
      lead,
      announcedAt: new Date(announcedMs).toISOString()
    }))
  };
}
