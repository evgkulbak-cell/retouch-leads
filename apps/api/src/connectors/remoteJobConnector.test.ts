import { afterEach, describe, expect, it, vi } from "vitest";
import { parseRemoteJobDate, remoteJobConnector } from "./remoteJobConnector.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("remoteJobConnector", () => {
  it("parses Russian publication dates from vacancy details", () => {
    expect(parseRemoteJobDate("Анна Частное лицо 3 июля 2021 Уровень зарплаты")).toBe("2021-07-03T09:00:00.000Z");
    expect(parseRemoteJobDate("С9Content 3 мая 2025 Требуемый опыт работы")).toBe("2025-05-03T09:00:00.000Z");
  });

  it("returns undefined when a real date is absent", () => {
    expect(parseRemoteJobDate("Ретушер удаленно без даты публикации")).toBeUndefined();
  });

  it("keeps collecting when one search query has a transient fetch failure", async () => {
    const searchHtml = `
      <div class="vacancy_item">
        <a href="/vacancy/show/1461654/retushyor-yuvelirnyj-brend-miestilo">Ретушёр (ювелирный бренд MIESTILO)</a>
        <h3>от 80 000 руб.</h3>
        <div class="col-xs-12 col-sm-12 col-md-12 col-lg-12 text-left">Описание вакансии: ретушь ювелирных изделий и цветокоррекция.</div>
        <span>23 июня 2026</span>
      </div>
      <hr>
    `;
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockImplementation(async () => new Response(searchHtml, { status: 200 }));

    const leads = await remoteJobConnector.collect();

    expect(fetchMock).toHaveBeenCalled();
    expect(leads.map((lead) => lead.externalId)).toEqual(["1461654"]);
    expect(leads[0]?.postedAt).toBe("2026-06-23T09:00:00.000Z");
  });

  it("keeps leads when a vacancy detail date fetch fails", async () => {
    const searchHtml = `
      <div class="vacancy_item">
        <a href="/vacancy/show/1460918/retusher">Ретушер</a>
        <h3>от 70 000 руб.</h3>
        <div class="col-xs-12 col-sm-12 col-md-12 col-lg-12 text-left">Ретушь и обработка фото для каталога.</div>
      </div>
      <hr>
    `;
    vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(searchHtml, { status: 200 }))
      .mockResolvedValueOnce(new Response("", { status: 200 }))
      .mockResolvedValueOnce(new Response("", { status: 200 }))
      .mockResolvedValueOnce(new Response("", { status: 200 }))
      .mockResolvedValueOnce(new Response("", { status: 200 }))
      .mockRejectedValueOnce(new TypeError("fetch failed"));

    const leads = await remoteJobConnector.collect();

    expect(leads.map((lead) => lead.externalId)).toEqual(["1460918"]);
    expect(leads[0]?.metadata?.postedAtKnown).toBe(false);
  });
});
