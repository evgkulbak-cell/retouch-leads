import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { LeadStore } from "../storage/leadStore.js";
import { getConnector, getSourceSummaries, isConnectorCollectable } from "./registry.js";
import { setRuntimeSourceDisabled } from "../storage/disabledSourceStore.js";

describe("source registry summaries", () => {
  it("shows event ingest sources as active non-collectable sources", () => {
    const summaries = getSourceSummaries(new LeadStore());
    const byId = new Map(summaries.map((source) => [source.id, source]));

    for (const sourceId of ["email-alert-ingest", "external-webhook-ingest", "manual-social-import"]) {
      const source = byId.get(sourceId);

      expect(source?.enabled).toBe(true);
      expect(source?.collectable).toBe(false);
      expect(source?.configuration?.status).toBe("event");
    }
  });

  it("includes last qualified lead freshness separately from raw lead freshness", () => {
    const store = new LeadStore();

    store.upsertRaw([
      {
        sourceId: "telegram-public-watchlist",
        externalId: "telegram/qualified",
        title: "Нужен ретушер",
        body: "Нужна ретушь портретов, цветокоррекция кожи и чистка фона.",
        url: "https://t.me/example/1",
        postedAt: "2026-06-10T12:00:00.000Z",
        languageHint: "ru"
      },
      {
        sourceId: "telegram-public-watchlist",
        externalId: "telegram/video-noise",
        title: "Photo Retouch, Reels, Video Editing",
        body: "Need a specialist for photo retouching, reels, subtitles, clips, audio and short-form video editing.",
        url: "https://t.me/example/2",
        postedAt: "2026-06-10T13:00:00.000Z",
        languageHint: "en"
      }
    ]);

    const source = getSourceSummaries(store).find((item) => item.id === "telegram-public-watchlist");

    expect(source?.lastLeadAt).toBe("2026-06-10T13:00:00.000Z");
    expect(source?.lastQualifiedLeadAt).toBe("2026-06-10T12:00:00.000Z");
  });

  it("disables configured sources through DISABLED_SOURCE_IDS", () => {
    const previous = process.env.DISABLED_SOURCE_IDS;
    process.env.DISABLED_SOURCE_IDS = "telegram-public-watchlist";

    try {
      const source = getSourceSummaries(new LeadStore()).find((item) => item.id === "telegram-public-watchlist");
      const connector = getConnector("telegram-public-watchlist");

      expect(source?.enabled).toBe(false);
      expect(source?.collectable).toBe(false);
      expect(connector ? isConnectorCollectable(connector) : false).toBe(false);
    } finally {
      if (previous === undefined) {
        delete process.env.DISABLED_SOURCE_IDS;
      } else {
        process.env.DISABLED_SOURCE_IDS = previous;
      }
    }
  });

  it("disables sources through the runtime disabled source store", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "retouch-disabled-sources-"));
    const previous = process.env.DISABLED_SOURCE_STORE_FILE;
    process.env.DISABLED_SOURCE_STORE_FILE = join(tempDir, "disabled-sources.json");

    try {
      setRuntimeSourceDisabled("telegram-public-watchlist", true);
      const source = getSourceSummaries(new LeadStore()).find((item) => item.id === "telegram-public-watchlist");

      expect(source?.enabled).toBe(false);
      expect(source?.collectable).toBe(false);
    } finally {
      if (previous === undefined) {
        delete process.env.DISABLED_SOURCE_STORE_FILE;
      } else {
        process.env.DISABLED_SOURCE_STORE_FILE = previous;
      }

      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
