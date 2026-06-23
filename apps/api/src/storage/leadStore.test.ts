import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LeadStore } from "./leadStore.js";
import type { Lead, RawLead } from "../types.js";

const tempDirs: string[] = [];

function createTempStorePath(): string {
  const dir = mkdtempSync(join(tmpdir(), "retouch-leads-store-"));
  tempDirs.push(dir);
  return join(dir, "leads.json");
}

function rawLead(overrides: Partial<RawLead> = {}): RawLead {
  return {
    sourceId: "telegram-public-watchlist",
    externalId: "telegram/1",
    title: "Ищу ретушера",
    body: "Нужна глубокая ретушь 10 портретов. Пришлите портфолио.",
    url: "https://t.me/example/1",
    postedAt: "2026-06-06T12:00:00.000Z",
    languageHint: "ru",
    ...overrides
  };
}

function persistedLead(overrides: Partial<Lead> = {}): Lead {
  const raw = rawLead(overrides);

  return {
    ...raw,
    id: "lead_old",
    dedupeKey: "old-key",
    normalizedText: `${raw.title} ${raw.body}`.toLowerCase(),
    language: raw.languageHint ?? "ru",
    status: "new",
    score: 100,
    scoreReasons: ["test"],
    tags: ["retouch"],
    createdAt: "2026-06-10T12:00:00.000Z",
    updatedAt: "2026-06-10T12:00:00.000Z",
    ...overrides
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("LeadStore persistence", () => {
  it("reports created and updated items separately", () => {
    const store = new LeadStore();
    const first = store.upsertRawDetailed([rawLead()]);
    const second = store.upsertRawDetailed([
      rawLead({
        body: "Нужна глубокая ретушь 12 портретов. Пришлите портфолио."
      })
    ]);

    expect(first.created).toBe(1);
    expect(first.updated).toBe(0);
    expect(second.created).toBe(0);
    expect(second.updated).toBe(1);
    expect(second.updatedItems[0]?.body).toContain("12 портретов");
  });

  it("keeps announced leads announced after restart", () => {
    const storePath = createTempStorePath();
    const firstStore = new LeadStore(storePath);
    const [lead] = firstStore.upsertRaw([rawLead()]);

    firstStore.markAnnounced(lead.id);

    const restartedStore = new LeadStore(storePath);

    expect(restartedStore.get(lead.id)?.announcedAt).toBeDefined();
    expect(restartedStore.list({ unannounced: true })).toEqual([]);
  });

  it("persists telegram delivery receipts before and after announcement", () => {
    const storePath = createTempStorePath();
    const firstStore = new LeadStore(storePath);
    const [lead] = firstStore.upsertRaw([rawLead()]);
    const firstDelivery = {
      channel: "telegram" as const,
      destinationKey: "hash-user-1",
      destinationLabel: "88...41",
      messageId: "552",
      deliveredAt: "2026-06-10T12:01:00.000Z"
    };
    const duplicateDelivery = {
      ...firstDelivery,
      messageId: "553",
      deliveredAt: "2026-06-10T12:02:00.000Z"
    };
    const secondDelivery = {
      channel: "telegram" as const,
      destinationKey: "hash-user-2",
      destinationLabel: "43...60",
      messageId: "554",
      deliveredAt: "2026-06-10T12:03:00.000Z"
    };

    firstStore.recordAnnouncementDelivery(lead.id, firstDelivery);
    firstStore.markAnnounced(lead.id, [duplicateDelivery, secondDelivery]);

    const restartedStore = new LeadStore(storePath);
    const restartedLead = restartedStore.get(lead.id);

    expect(restartedLead?.announcedAt).toBeDefined();
    expect(restartedLead?.announcementDeliveries).toEqual([firstDelivery, secondDelivery]);
  });

  it("does not overwrite delivery receipts from another store instance when announcing", () => {
    const storePath = createTempStorePath();
    const initialStore = new LeadStore(storePath);
    const [lead] = initialStore.upsertRaw([rawLead()]);
    const staleStore = new LeadStore(storePath);
    const deliveryStore = new LeadStore(storePath);
    const firstDelivery = {
      channel: "telegram" as const,
      destinationKey: "hash-user-1",
      destinationLabel: "88...41",
      messageId: "552",
      deliveredAt: "2026-06-10T12:01:00.000Z"
    };
    const secondDelivery = {
      channel: "telegram" as const,
      destinationKey: "hash-user-2",
      destinationLabel: "43...60",
      messageId: "553",
      deliveredAt: "2026-06-10T12:02:00.000Z"
    };

    deliveryStore.recordAnnouncementDelivery(lead.id, firstDelivery);
    staleStore.markAnnounced(lead.id, [secondDelivery]);

    const restartedStore = new LeadStore(storePath);
    const restartedLead = restartedStore.get(lead.id);

    expect(restartedLead?.announcedAt).toBeDefined();
    expect(restartedLead?.announcementDeliveries).toEqual([firstDelivery, secondDelivery]);
  });

  it("does not overwrite delivery receipts from another store instance when saving collected leads", () => {
    const storePath = createTempStorePath();
    const initialStore = new LeadStore(storePath);
    const [lead] = initialStore.upsertRaw([rawLead()]);
    const staleCollectorStore = new LeadStore(storePath);
    const deliveryStore = new LeadStore(storePath);
    const delivery = {
      channel: "telegram" as const,
      destinationKey: "hash-user-1",
      destinationLabel: "88...41",
      messageId: "552",
      deliveredAt: "2026-06-10T12:01:00.000Z"
    };

    deliveryStore.recordAnnouncementDelivery(lead.id, delivery);
    staleCollectorStore.upsertRaw([
      rawLead({
        body: "Нужна глубокая ретушь 12 портретов. Пришлите портфолио."
      })
    ]);

    const restartedStore = new LeadStore(storePath);
    const restartedLead = restartedStore.get(lead.id);

    expect(restartedLead?.body).toContain("12 портретов");
    expect(restartedLead?.announcementDeliveries).toEqual([delivery]);
  });

  it("filters auto-postable candidates by new status", () => {
    const store = new LeadStore();
    const [freshLead] = store.upsertRaw([
      rawLead({
        externalId: "telegram/new",
        title: "Нужен ретушер",
        body: "Нужна ретушь портретов и цветокоррекция.",
        postedAt: "2026-06-10T12:00:00.000Z"
      }),
      rawLead({
        externalId: "telegram/rejected",
        title: "Нужен ретушер",
        body: "Нужна ретушь каталога.",
        postedAt: "2026-06-10T12:05:00.000Z"
      })
    ]);
    const rejected = store
      .list({ minScore: 0 })
      .find((lead) => lead.externalId === "telegram/rejected");

    if (!rejected) {
      throw new Error("Rejected test lead was not created");
    }

    store.updateStatus(rejected.id, "rejected");

    expect(store.list({ status: "new", unannounced: true }).map((lead) => lead.id)).toEqual([freshLead.id]);
  });

  it("reports the last qualified lead date separately from the last collected lead date", () => {
    const store = new LeadStore();

    store.upsertRaw([
      rawLead({
        externalId: "telegram/qualified",
        title: "Нужен ретушер",
        body: "Нужна ретушь портретов, цветокоррекция кожи и чистка фона.",
        postedAt: "2026-06-10T12:00:00.000Z"
      }),
      rawLead({
        externalId: "telegram/noise",
        title: "Нужен фотограф на мероприятие",
        body: "Съемка торжества, репортаж гостей и исходники в JPEG.",
        postedAt: "2026-06-10T13:00:00.000Z"
      })
    ]);

    expect(store.lastLeadAtBySource("telegram-public-watchlist")).toBe("2026-06-10T13:00:00.000Z");
    expect(store.lastQualifiedLeadAtBySource("telegram-public-watchlist", 35)).toBe("2026-06-10T12:00:00.000Z");
  });

  it("reserves unannounced leads so parallel bot senders cannot take the same lead", () => {
    const store = new LeadStore();
    const [lead] = store.upsertRaw([
      rawLead({
        externalId: "telegram/fresh-reserve",
        title: "Нужен ретушер",
        body: "Нужна ретушь портретов и цветокоррекция.",
        postedAt: new Date().toISOString()
      })
    ]);

    const reserved = store.reserveForAnnouncement(
      { status: "new", unannounced: true, minScore: 35 },
      { ttlMs: 60_000 }
    );

    expect(reserved.map((item) => item.id)).toEqual([lead.id]);
    expect(reserved[0]?.announcementReservedUntil).toBeDefined();
    expect(store.list({ status: "new", unannounced: true, minScore: 35 })).toEqual([]);

    store.markAnnounced(lead.id);

    expect(store.get(lead.id)?.announcementReservedUntil).toBeUndefined();
  });

  it("deduplicates telegram mirrors against marketplace URLs", () => {
    const store = new LeadStore();
    const kworkUrl = "https://kwork.ru/projects/3192491/view";

    store.upsertRaw([
      rawLead({
        sourceId: "kwork-projects",
        externalId: "3192491",
        title: "Фотошоп фотографий",
        body: "Необходимо в фотошоп обработать порядка 5 фотографий.",
        url: kworkUrl
      }),
      rawLead({
        sourceId: "telegram-public-watchlist",
        externalId: "kwork_market/919514",
        title: "Фотошоп фотографий",
        body: "Фотошоп фотографий\n\nНеобходимо в фотошоп обработать порядка 5 фотографий.\nПроект: 3192491",
        url: kworkUrl
      })
    ]);

    const [lead] = store.list({ minScore: 0 });

    expect(store.list({ minScore: 0 })).toHaveLength(1);
    expect(lead.sourceId).toBe("kwork-projects");
    expect(lead.url).toBe(kworkUrl);
  });

  it("deduplicates reposted telegram jobs by contact and order fingerprint", () => {
    const store = new LeadStore();

    store.upsertRaw([
      rawLead({
        externalId: "metaboxwork/400",
        title: "ЕСТЬ РАБОТА",
        body:
          "ЕСТЬ РАБОТА\n\nРетушёр fashion-фотографии (лукбук)\n\nИщем ретушёра, который специализируется в fashion фотографии (каталоги, лукбуки) для работы над съёмками бренда одежды.\nЗадачи: лукбук на ~100 кадров, проработка кожи модели, отпарить помятости и складки на одежде, подчистить фон.\nСроки: 3-4 дня от момента передачи хайрезов.\nГонорар: 300 руб./кадр.\nДля отклика: @pddeni",
        url: "https://t.me/metaboxwork/400"
      }),
      rawLead({
        externalId: "sova_freelance/15630",
        title: "Ищу ретушёра fashion-фотографии",
        body:
          "Ищу ретушёра, который специализируется в fashion фотографии (каталоги, лукбуки) для работы над съёмками бренда одежды.\nЗадача: лукбук на ~100 кадров, нужна проработка кожи модели, отпарить помятости и складки на одежде, подчистить фон.\nСроки: 3-4 дня от момента передачи хайрезов.\nГонорар: 300 руб./кадр.\nЕсли подходят условия — пишите мне в личку. @pddeni",
        url: "https://t.me/sova_freelance/15630"
      })
    ]);

    expect(store.list({ minScore: 0 })).toHaveLength(1);
  });

  it("rebuilds persisted dedupe keys and collapses old telegram mirrors on startup", () => {
    const storePath = createTempStorePath();

    writeFileSync(
      storePath,
      JSON.stringify(
        {
          version: 1,
          leads: [
            persistedLead({
              id: "lead_old_metabox",
              dedupeKey: "telegram-contact:old-metabox",
              externalId: "metaboxwork/400",
              title: "ЕСТЬ РАБОТА",
              body:
                "ЕСТЬ РАБОТА\n\nРетушёр fashion-фотографии (лукбук)\n\nИщем ретушёра, который специализируется в fashion фотографии (каталоги, лукбуки) для работы над съёмками бренда одежды.\nЗадачи: лукбук на ~100 кадров, проработка кожи модели, отпарить помятости и складки на одежде, подчистить фон.\nСроки: 3-4 дня от момента передачи хайрезов.\nГонорар: 300 руб./кадр.\nДля отклика: @pddeni",
              url: "https://t.me/metaboxwork/400"
            }),
            persistedLead({
              id: "lead_old_sova",
              dedupeKey: "telegram-contact:old-sova",
              externalId: "sova_freelance/15630",
              title: "Ищу ретушёра fashion-фотографии",
              body:
                "Ищу ретушёра, который специализируется в fashion фотографии (каталоги, лукбуки) для работы над съёмками бренда одежды.\nЗадача: лукбук на ~100 кадров, нужна проработка кожи модели, отпарить помятости и складки на одежде, подчистить фон.\nСроки: 3-4 дня от момента передачи хайрезов.\nГонорар: 300 руб./кадр.\nЕсли подходят условия - пишите мне в личку. @pddeni",
              url: "https://t.me/sova_freelance/15630",
              announcedAt: "2026-06-10T12:05:00.000Z"
            })
          ]
        },
        null,
        2
      )
    );

    const restartedStore = new LeadStore(storePath);
    const leads = restartedStore.list({ minScore: 0 });

    expect(leads).toHaveLength(1);
    expect(leads[0]?.announcedAt).toBe("2026-06-10T12:05:00.000Z");
  });

  it("deduplicates full telegram retoucher posts against extracted retoucher sections", () => {
    const store = new LeadStore();

    store.upsertRaw([
      rawLead({
        externalId: "myeventhunter/50458",
        title: "Ретушер (№143868)",
        body:
          'Ретушер (№143868)\n\n#ретушер\n\nНужен портретный ретушер. До 250 р за фото. Рассматриваю только тех кто сразу присылает ссылки на портфолио, без "зайдите на мою страницу и посмотрите". Присылайте пожалуйста только обработку студийных фотографий, желательно портретов. Тест - 1 оплачиваемая фотка.',
        url: "https://t.me/myeventhunter/50458",
        metadata: {
          source: "telegram",
          channel: "myeventhunter",
          postUrl: "https://t.me/myeventhunter/50458",
          postedAtKnown: true
        }
      }),
      rawLead({
        externalId: "myeventhunter/50458#retouch-1",
        title: "Telegram-заявка",
        body:
          '#ретушер\nНужен портретный ретушер. До 250 р за фото. Рассматриваю только тех кто сразу присылает ссылки на портфолио, без "зайдите на мою страницу и посмотрите". Присылайте пожалуйста только обработку студийных фотографий, желательно портретов. Тест - 1 оплачиваемая фотка.',
        url: "https://t.me/myeventhunter/50458",
        metadata: {
          source: "telegram",
          channel: "myeventhunter",
          postUrl: "https://t.me/myeventhunter/50458",
          originalExternalId: "myeventhunter/50458",
          telegramSegment: 1,
          postedAtKnown: true
        }
      })
    ]);

    expect(store.list({ minScore: 0 })).toHaveLength(1);
  });

  it("rescoring persisted leads on startup applies new filters", () => {
    const storePath = createTempStorePath();
    const [lead] = new LeadStore().upsertRaw([
      rawLead({
        externalId: "telegram/presentation",
        title: "Создание презентации",
        body: "Сделать презу со смешными картинками. Бюджет 6000 ₽. #презентации_инфографика",
        budget: "6 000 ₽"
      })
    ]);

    writeFileSync(storePath, JSON.stringify({ version: 1, leads: [{ ...lead, score: 90 }] }, null, 2));

    const restartedStore = new LeadStore(storePath);

    expect(restartedStore.get(lead.id)?.score).toBeLessThan(35);
  });
});
