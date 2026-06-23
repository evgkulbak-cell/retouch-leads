import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SourceRunStore } from "./sourceRunStore.js";

const tempDirs: string[] = [];

function createTempStorePath(): string {
  const dir = mkdtempSync(join(tmpdir(), "retouch-source-runs-"));
  tempDirs.push(dir);
  return join(dir, "source-runs.json");
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("SourceRunStore", () => {
  it("persists source run summaries across restarts", () => {
    const storePath = createTempStorePath();
    const firstStore = new SourceRunStore(storePath);

    firstStore.set("telegram-public-watchlist", {
      status: "ok",
      lastCheckedAt: "2026-06-10T12:00:00.000Z",
      lastSuccessAt: "2026-06-10T12:00:00.000Z",
      lastCollected: 12,
      lastImported: 2,
      lastUpdated: 10,
      lastDurationMs: 345
    });

    const restartedStore = new SourceRunStore(storePath);
    const restored = restartedStore.getAll().get("telegram-public-watchlist");

    expect(restored?.status).toBe("ok");
    expect(restored?.lastImported).toBe(2);
    expect(restored?.lastDurationMs).toBe(345);
  });
});
