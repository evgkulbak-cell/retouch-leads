import { afterEach, describe, expect, it, vi } from "vitest";
import { freelanceJobConnector } from "./freelanceJobConnector.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("freelanceJobConnector", () => {
  it("keeps collecting when one FreelanceJob page has a transient fetch failure", async () => {
    const projectHtml = `
      <a href="/project/123/">Нужна ретушь фото для каталога</a>
      <a href="/project/124/">123</a>
    `;
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(new Response(projectHtml, { status: 200 }));

    const leads = await freelanceJobConnector.collect();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(leads.map((lead) => lead.externalId)).toEqual(["project-123"]);
    expect(leads[0]?.title).toBe("Нужна ретушь фото для каталога");
  });

  it("throws only when every FreelanceJob page fails", async () => {
    vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(new Response("", { status: 503 }));

    await expect(freelanceJobConnector.collect()).rejects.toThrow(
      "FreelanceJob fetch failed: fetch failed; FreelanceJob 503"
    );
  });
});
