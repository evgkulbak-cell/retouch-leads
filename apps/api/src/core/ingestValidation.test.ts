import { describe, expect, it } from "vitest";
import { normalizeEmailIngestPayload } from "./emailIngest.js";
import { buildIngestValidation } from "./ingestValidation.js";
import { normalizeWebhookIngestPayload } from "./webhookIngest.js";

describe("buildIngestValidation", () => {
  it("marks relevant webhook payloads as sendable without persisting them", () => {
    const postedAt = new Date().toISOString();
    const rawLeads = normalizeWebhookIngestPayload({
      sourceId: "external-webhook-ingest",
      externalId: "validation-webhook-1",
      title: "Product photo retouching for ecommerce catalog",
      body: "Need Photoshop cleanup, color correction and background removal for product photos.",
      url: "https://example.com/jobs/retouch",
      postedAt,
      languageHint: "en"
    });
    const validation = buildIngestValidation(rawLeads, {
      minScore: 35,
      includeUnknownDates: false,
      maxAgeHours: 72
    });

    expect(validation.normalized).toBe(1);
    expect(validation.sendable).toBe(1);
    expect(validation.items[0]?.sendable).toBe(true);
    expect(validation.items[0]?.qualified).toBe(true);
  });

  it("reports rejected email alert noise", () => {
    const date = new Date().toISOString();
    const rawLeads = normalizeEmailIngestPayload({
      provider: "Google Alerts",
      subject: "Google Alert - logo designer needed",
      text: "Looking for a logo designer for a new brand identity.",
      date
    });
    const validation = buildIngestValidation(rawLeads, {
      minScore: 35,
      includeUnknownDates: false,
      maxAgeHours: 72
    });

    expect(validation.sendable).toBe(0);
    expect(validation.rejected).toBe(1);
    expect(validation.rejectedByReason.low_score).toBe(1);
    expect(validation.items[0]?.sendable).toBe(false);
  });
});
