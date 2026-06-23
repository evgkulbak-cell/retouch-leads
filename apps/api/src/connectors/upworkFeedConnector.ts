import { createConfiguredFeedConnector } from "./configuredFeedConnector.js";

export const upworkFeedConnector = createConfiguredFeedConnector({
  source: {
    id: "upwork-photo-jobs",
    title: "Upwork photo jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Configured RSS/Atom/JSON feed from approved Upwork API access or an external job-alert bridge",
    notes:
      "Для учеников за границей: Upwork недоступен для части пользователей из РФ. Без настроенного UPWORK_FEED_URLS источник не импортирует заявки."
  },
  urlsEnv: "UPWORK_FEED_URLS",
  authHeaderEnv: "UPWORK_FEED_AUTH_HEADER",
  sourceName: "upwork",
  metadata: {
    abroadOnly: true
  }
});
