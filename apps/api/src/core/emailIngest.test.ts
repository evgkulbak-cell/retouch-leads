import { describe, expect, it } from "vitest";
import { normalizeEmailIngestPayload } from "./emailIngest.js";
import { scoreLead } from "./scoring.js";

describe("email ingest normalization", () => {
  it("normalizes job-alert emails into retouch leads", () => {
    const [lead] = normalizeEmailIngestPayload({
      subject: "Upwork Job Alert: Photo retoucher needed for product photos",
      from: "Upwork <alerts@upwork.com>",
      date: "2026-06-10T18:30:00.000Z",
      messageId: "<upwork-photo-retouch-1@example.com>",
      html:
        '<p>Client needs photo retouching and color correction for ecommerce product photos. Paid job.</p><a href="https://www.google.com/url?q=https%3A%2F%2Fwww.upwork.com%2Fjobs%2Fphoto-retoucher_%7E0123%3Futm_source%3Dalert&amp;sa=D">View job</a>'
    });

    expect(lead.sourceId).toBe("email-alert-ingest");
    expect(lead.title).toBe("Photo retoucher needed for product photos");
    expect(lead.externalId).toBe("<upwork-photo-retouch-1@example.com>");
    expect(lead.url).toBe("https://www.upwork.com/jobs/photo-retoucher_~0123");
    expect(lead.metadata?.provider).toBe("upwork");
    expect(lead.metadata?.postedAtKnown).toBe(true);
    expect(lead.metadata?.postedAtSource).toBe("email_date");
    expect(scoreLead(lead).score).toBeGreaterThanOrEqual(35);
  });

  it("uses receivedAt as a known date for email parser automations", () => {
    const [lead] = normalizeEmailIngestPayload({
      subject: "Fiverr Brief: background removal photo task",
      receivedAt: "2026-06-13T10:30:00.000Z",
      text: "Paid background removal for 40 product photos. https://example.com/job/2",
      provider: "Fiverr"
    });

    expect(lead.postedAt).toBe("2026-06-13T10:30:00.000Z");
    expect(lead.metadata?.postedAtKnown).toBe(true);
    expect(lead.metadata?.postedAtSource).toBe("received_at");
  });

  it("supports batches from email parser automations", () => {
    const leads = normalizeEmailIngestPayload({
      items: [
        {
          subject: "Google Alert - looking for photo editor",
          text: "Need photo editor for wedding photo editing. https://example.com/job/1",
          provider: "Google Alerts"
        },
        {
          subject: "Fiverr Brief: background removal photo task",
          text: "Paid background removal for 40 product photos. https://example.com/job/2",
          provider: "Fiverr"
        }
      ]
    });

    expect(leads).toHaveLength(2);
    expect(leads.map((lead) => lead.metadata?.provider)).toEqual(["google-alerts", "fiverr"]);
    expect(leads.every((lead) => lead.metadata?.postedAtKnown === true)).toBe(true);
    expect(leads.every((lead) => lead.metadata?.postedAtSource === "ingested_at")).toBe(true);
  });

  it("can preserve unknown dates for archive imports", () => {
    const [lead] = normalizeEmailIngestPayload(
      {
        subject: "Google Alert - looking for photo editor",
        text: "Need photo editor for wedding photo editing. https://example.com/job/1",
        provider: "Google Alerts"
      },
      { assumeMissingDateFresh: false }
    );

    expect(lead.metadata?.postedAtKnown).toBe(false);
    expect(lead.metadata?.postedAtSource).toBe("ingested_at_unknown");
  });
});
