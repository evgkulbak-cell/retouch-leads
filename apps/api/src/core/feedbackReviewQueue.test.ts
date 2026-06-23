import { describe, expect, it } from "vitest";
import { LeadStore } from "../storage/leadStore.js";
import type { RawLead } from "../types.js";
import { buildFeedbackReviewQueue } from "./feedbackReviewQueue.js";

const nowMs = Date.parse("2026-06-18T12:00:00.000Z");

function rawLead(overrides: Partial<RawLead> = {}): RawLead {
  return {
    sourceId: "hh-vacancies",
    externalId: "lead-1",
    title: "Ретушер",
    body: "Ретушь и обработка фото в Photoshop, цветокоррекция каталога.",
    url: "https://example.test/lead-1",
    postedAt: "2026-06-18T10:00:00.000Z",
    languageHint: "ru",
    metadata: {
      postedAtKnown: true
    },
    ...overrides
  };
}

function announcedStore(rawLeads: RawLead[]) {
  const store = new LeadStore();
  const leads = store.upsertRaw(rawLeads);

  for (const lead of leads) {
    store.markAnnounced(lead.id, [
      {
        channel: "telegram",
        destinationKey: "test",
        destinationLabel: "test",
        deliveredAt: "2026-06-18T10:30:00.000Z"
      }
    ]);
  }

  return store;
}

describe("buildFeedbackReviewQueue", () => {
  it("keeps only delivered, current-policy qualified leads without feedback", () => {
    const store = announcedStore([
      rawLead({ externalId: "good", title: "Ретушер для каталога" }),
      rawLead({
        externalId: "reviewed",
        url: "https://example.test/reviewed",
        title: "Photo retoucher",
        body: "Product photo retouching and color correction.",
        languageHint: "en"
      }),
      rawLead({
        externalId: "noise",
        url: "https://example.test/noise",
        title: "Подготовка макета персонажа для акриловых брелков",
        body: "Убрать фон, подготовить PSD и AI для лазерной резки и печати.",
        budget: "5000 ₽"
      }),
      rawLead({
        externalId: "excluded",
        sourceId: "freelancer-projects",
        url: "https://example.test/excluded",
        title: "Product photo retouching",
        body: "Need retouching and background cleanup.",
        languageHint: "en"
      })
    ]);
    const leads = store.list({ minScore: 0 });
    const reviewed = leads.find((lead) => lead.externalId === "reviewed");

    const queue = buildFeedbackReviewQueue(
      leads,
      [{ leadId: reviewed?.id, action: "good" }],
      {
        limit: 10,
        minScore: 35,
        includeDemo: false,
        includeUnknownDates: false,
        maxAgeHours: 72,
        excludedSourceIds: new Set(["freelancer-projects"]),
        nowMs
      }
    );

    expect(queue.items.map((item) => item.lead.externalId)).toEqual(["good"]);
    expect(queue.total).toBe(1);
  });
});
