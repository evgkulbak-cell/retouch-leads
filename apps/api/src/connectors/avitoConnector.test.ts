import { afterEach, describe, expect, it, vi } from "vitest";
import { avitoConnector } from "./avitoConnector.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("avitoConnector", () => {
  it("backs off instead of keeping the source in error on Avito rate limits", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-23T10:00:00.000Z"));

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 429 }));

    await expect(avitoConnector.collect()).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await expect(avitoConnector.collect()).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
