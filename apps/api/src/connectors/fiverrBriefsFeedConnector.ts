import { createConfiguredFeedConnector } from "./configuredFeedConnector.js";

export const fiverrBriefsFeedConnector = createConfiguredFeedConnector({
  source: {
    id: "fiverr-photo-briefs",
    title: "Fiverr photo briefs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Configured RSS/Atom/JSON feed from Fiverr Briefs/email alerts/automation bridge",
    notes:
      "Для учеников за границей: Fiverr Briefs приходят внутри аккаунта продавца. Без настроенного FIVERR_BRIEFS_FEED_URLS источник не импортирует заявки."
  },
  urlsEnv: "FIVERR_BRIEFS_FEED_URLS",
  authHeaderEnv: "FIVERR_BRIEFS_FEED_AUTH_HEADER",
  sourceName: "fiverr",
  metadata: {
    abroadOnly: true
  }
});
