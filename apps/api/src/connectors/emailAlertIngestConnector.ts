import type { LeadConnector } from "./types.js";

export const emailAlertIngestConnector: LeadConnector = {
  source: {
    id: "email-alert-ingest",
    title: "Email/job alert ingest",
    kind: "manual",
    languages: ["ru", "en", "mixed", "unknown"],
    enabled: true,
    method: "POST /admin/ingest/email from Make/Zapier/Mailgun/SendGrid/email parsers",
    notes:
      "Событийный вход для job-alert писем и уведомлений: Upwork/Fiverr/Indeed/LinkedIn/Google Alerts/партнерские письма. После ingest заявки уходят в общий scoring и автопостинг."
  },
  async collect() {
    return [];
  }
};
