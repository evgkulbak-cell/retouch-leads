import { createConfiguredFeedConnector } from "./configuredFeedConnector.js";

export const customRetouchFeedsConnector = createConfiguredFeedConnector({
  source: {
    id: "custom-retouch-feeds",
    title: "Custom retouch feeds",
    kind: "watchlist",
    languages: ["ru", "en"],
    enabled: true,
    method: "Configured RSS/Atom/JSON feeds from job alerts, public boards, or automation bridges",
    notes:
      "Универсальный feed-слой для новых источников без отдельного коннектора. URL перечисляются в CUSTOM_RETOUCH_FEED_URLS, каждый элемент проходит общий retouch scoring."
  },
  urlsEnv: "CUSTOM_RETOUCH_FEED_URLS",
  authHeaderEnv: "CUSTOM_RETOUCH_FEED_AUTH_HEADER",
  sourceName: "custom-retouch-feed",
  languageHint: "unknown"
});
