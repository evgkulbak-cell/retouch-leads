import { describe, expect, it } from "vitest";
import { LeadStore } from "../storage/leadStore.js";
import { buildAutoPostDiagnostics, buildAutoPostPreview } from "./autopost.js";
import { normalizeWebhookIngestPayload } from "./webhookIngest.js";
import type { RawLead } from "../types.js";

const nowMs = Date.parse("2026-06-10T18:00:00.000Z");

function rawWebhookLead(overrides: Partial<RawLead> = {}): RawLead {
  return {
    sourceId: "external-webhook-ingest",
    externalId: "webhook/retouch-1",
    title: "Product photo retouching for ecommerce catalog",
    body: "Need Photoshop cleanup, color correction and background removal for 12 product photos.",
    url: "https://example.com/jobs/retouch-1",
    budget: "$150",
    postedAt: "2026-06-10T17:55:00.000Z",
    languageHint: "en",
    metadata: {
      ingest: "webhook",
      postedAtKnown: true
    },
    ...overrides
  };
}

function diagnosticsFor(rawLeads: RawLead[]) {
  const store = new LeadStore();
  store.upsertRaw(rawLeads);

  return buildAutoPostDiagnostics(store.list({ unannounced: true, minScore: 0 }), {
    minScore: 35,
    includeDemo: false,
    includeUnknownDates: false,
    maxAgeHours: 72,
    sampleLimit: 5,
    nowMs
  });
}

describe("buildAutoPostDiagnostics", () => {
  it("keeps fresh relevant webhook leads as auto-post candidates", () => {
    const result = diagnosticsFor([rawWebhookLead()]);

    expect(result.totals.candidates).toBe(1);
    expect(result.candidatePreview[0]?.sourceId).toBe("external-webhook-ingest");
    expect(result.totals.rejectedByReason.low_score).toBe(0);
    expect(result.totals.rejectedByReason.unknown_date).toBe(0);
  });

  it("rejects configured low-end sources before auto-posting", () => {
    const store = new LeadStore();
    store.upsertRaw([
      rawWebhookLead({
        sourceId: "freelancer-projects",
        externalId: "freelancer/cheap-1",
        url: "https://example.com/jobs/freelancer-cheap"
      }),
      rawWebhookLead({
        sourceId: "remote-job-vacancies",
        externalId: "remote-job/premium-1",
        url: "https://example.com/jobs/remote-job-premium"
      })
    ]);

    const result = buildAutoPostDiagnostics(store.list({ unannounced: true, minScore: 0 }), {
      minScore: 35,
      includeDemo: false,
      includeUnknownDates: false,
      maxAgeHours: 72,
      sampleLimit: 5,
      nowMs,
      inventoryLeads: store.list({ minScore: 0 }),
      excludedSourceIds: new Set(["freelancer-projects"])
    });

    expect(result.totals.candidates).toBe(1);
    expect(result.totals.rejectedByReason.excluded_source).toBe(1);
    expect(result.rejectedByReasonSource.excluded_source["freelancer-projects"]).toBe(1);
    expect(result.candidatePreview[0]?.sourceId).toBe("remote-job-vacancies");
    expect(result.inventory.freshQualifiedBySource["freelancer-projects"]).toBeUndefined();
  });

  it("rejects unknown-date webhook leads from auto-post by default", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/unknown-date",
        metadata: {
          ingest: "webhook",
          postedAtKnown: false
        }
      })
    ]);

    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.unknown_date).toBe(1);
    expect(result.rejectedPreview[0]?.reason).toBe("unknown_date");
  });

  it("reports low-score rejection samples and source counts", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/low-score",
        url: "https://example.com/jobs/low-score",
        title: "Landing page banner designer",
        body: "Need banner layout and typography for a website hero section.",
        budget: undefined
      })
    ]);

    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.low_score).toBe(1);
    expect(result.rejectedByReasonSource.low_score["external-webhook-ingest"]).toBe(1);
    expect(result.rejectedPreviewByReason.low_score[0]?.lead.title).toBe("Landing page banner designer");
  });

  it("rejects high-score data-entry and After Effects noise as off-topic for auto-post", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/excel-data",
        url: "https://example.com/jobs/excel-data",
        title: "Grocery Excel Data Entry",
        body:
          "Complete a catalogue spreadsheet from product names, collect brand, MRP, descriptions, category code, and attach a clear high-resolution product photo or image URL.",
        budget: "$200"
      }),
      rawWebhookLead({
        externalId: "webhook/after-effects",
        url: "https://example.com/jobs/after-effects",
        title: "Adobe After Effects (Кеинг, Трекинг, Шейпинг)",
        body:
          "Нужен монтажер: подобрать футажи, удалить фон в хромакее, сделать цветокоррекцию видео, трекинг, шейпы и отдать .aep проект.",
        budget: "3 000 ₽",
        languageHint: "ru"
      })
    ]);

    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.off_topic).toBe(2);
    expect(result.rejectedPreviewByReason.off_topic.map((item) => item.lead.title)).toContain(
      "Adobe After Effects (Кеинг, Трекинг, Шейпинг)"
    );
    expect(result.rejectedPreviewByReason.off_topic.map((item) => item.lead.title)).toContain(
      "Grocery Excel Data Entry"
    );
  });

  it("keeps direct photo cleanup requests as auto-post candidates", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/remove-person",
        url: "https://example.com/jobs/remove-person",
        title: "Photo Editing: Remove Person",
        body:
          "I need a skilled photo editor to remove a person from three family photographs, blend surrounding elements naturally, and deliver JPEG files. Experience with retouching required.",
        budget: "$80"
      }),
      rawWebhookLead({
        externalId: "webhook/classic-photo-editing",
        url: "https://example.com/jobs/classic-photo-editing",
        title: "Professional Photo Editing Needed",
        body:
          "The core job is classic photo retouching: colour correction, exposure balancing, background cleanup, and removing small imperfections. My immediate priority is still photography, with possible light video work later.",
        budget: "$180"
      }),
      rawWebhookLead({
        externalId: "webhook/ghost-mannequin",
        url: "https://example.com/jobs/ghost-mannequin",
        title: "Ghost Mannequin Image Editing",
        body:
          "I need a skilled image editor to remove backgrounds from over 150 clothing images and place them onto ghost mannequins. Photoshop experience required.",
        budget: "$250"
      })
    ]);

    expect(result.totals.candidates).toBe(3);
    expect(result.totals.rejectedByReason.off_topic).toBe(0);
  });

  it("rejects mixed video/photo briefs from auto-post", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/mixed-video",
        url: "https://example.com/jobs/mixed-video",
        title: "AI-Enhanced Photo & Video Editing",
        body:
          "I’m looking for a versatile editor who can take raw photos and footage and turn them into polished assets. For the still images, handle photo retouching, colour correction, meticulous background removal and subtle retouching. On the video side, edit footage, transitions, effects and audio.",
        budget: "$120"
      })
    ]);

    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.off_topic).toBe(1);
  });

  it("rejects software tools and AI face-swap magazine-cover work from auto-post", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/passport-cropper",
        url: "https://example.com/jobs/passport-cropper",
        title: "AI Passport Photo Cropper in bulk quantity",
        body:
          "Build a Windows desktop tool with a portable EXE, source code, AI face detection, model training notes, and passport-size JPEG export. Background removal may be added later.",
        budget: "$500"
      }),
      rawWebhookLead({
        externalId: "webhook/magazine-cover",
        url: "https://example.com/jobs/magazine-cover",
        title: "Ищу уверенного пользователя фотошоп плюс ИИ! 5 фото с журнальной ретушью",
        body:
          "Создать реалистичное фото на основе референсов: использовать лицо одного человека и тело/позу из другого, выполнить замену лица, сделать журнальную ретушь, оформить журнальную обложку, добавить название журнала и кадры папарацци.",
        budget: "5 000 ₽",
        languageHint: "ru"
      })
    ]);

    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.off_topic).toBe(2);
  });

  it("rejects print-production mockups and AI-retoucher posts without photo context from auto-post", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/acrylic-keychain",
        url: "https://example.com/jobs/acrylic-keychain",
        title: "Подготовка макета персонажа для производства акриловых брелков",
        body:
          "Есть изображения на вещах. Нужно убрать фон, восстановить детали, подготовить PSD/AI, Cut_Line, bleed и векторный контур для лазерной резки и УФ-печати.",
        budget: "5000 ₽",
        languageHint: "ru"
      }),
      rawWebhookLead({
        externalId: "webhook/ii-retoucher",
        url: "https://example.com/jobs/ii-retoucher",
        title: "Коллажист-ретушер / ИИ-ретушер",
        body: "Нужен специалист по коллажам и генеративной ИИ-ретуши.",
        languageHint: "ru"
      })
    ]);

    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.off_topic).toBe(2);
  });

  it("rejects low-value local retoucher roles from premium auto-post", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/copy-center",
        url: "https://example.com/jobs/copy-center",
        title: "Фотограф-ретушер в копировальный центр",
        body:
          "Ищем фотографа-ретушера в копировальный центр. Обязанности: фотографировать, обрабатывать фото на документы, прием заказов в печать. Зарплата: 18 750 - 89 999 руб.",
        budget: "18 750 - 89 999 руб.",
        languageHint: "ru"
      }),
      rawWebhookLead({
        externalId: "webhook/child-center",
        url: "https://example.com/jobs/child-center",
        title: "Ретушер в детский центр",
        body:
          "Открыта вакансия ретушера в детский центр. Ретушь и цветокоррекция фотографий, взаимодействие с фотографами и администратором, информирование гостей центра.",
        budget: "50 000 - 70 000 ₽",
        languageHint: "ru"
      }),
      rawWebhookLead({
        externalId: "webhook/offline-photo-helper",
        url: "https://example.com/jobs/offline-photo-helper",
        title: "Ретушер - помощник фотографа",
        body:
          "Работа не удаленная. Нужно помогать фотографу на съемках, общаться с гостями, отбирать кадры и выполнять легкую ретушь после фотосессий.",
        budget: "60 000 - 90 000 ₽",
        languageHint: "ru"
      })
    ]);

    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.off_topic).toBe(3);
  });

  it("rejects photojournalist roles even when the body mentions retouching", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/photojournalist",
        url: "https://example.com/jobs/photojournalist",
        title: "Фотокорреспондент",
        body:
          "Фиксация изображения фотографической аппаратурой, выбор границ фотокадра, организация схемы освещения, ретушь и цветокоррекция материалов после съемки.",
        budget: "45 000 ₽",
        languageHint: "ru"
      })
    ]);

    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.off_topic).toBe(1);
  });

  it("rejects photographer-retoucher shooting roles from premium auto-post", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/passport-photographer-retoucher",
        url: "https://example.com/jobs/passport-photographer-retoucher",
        title: "Портретный фотограф/Ретушер",
        body: "Компания: Вау!Паспорт Локация: Москва Зарплата: 45000-65000 RUR График: flexible",
        budget: "45000-65000 RUR",
        languageHint: "ru"
      }),
      rawWebhookLead({
        externalId: "webhook/product-photographer-retoucher",
        url: "https://example.com/jobs/product-photographer-retoucher",
        title: "Предметный фотограф - ретушер",
        body:
          "Прикладывайте портфолио с примерами работ по предметной съемке. Внимательно ознакомьтесь с адресом, где проходят съемки.",
        budget: "100 000 ₽",
        languageHint: "ru"
      })
    ]);

    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.off_topic).toBe(2);
  });

  it("rejects generic Photoshop composition tasks without direct retouching", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/generic-photoshop-picture",
        url: "https://example.com/jobs/generic-photoshop-picture",
        title: "Фотошоп сделать картинку",
        body:
          "Сделать аналогичную картинку. Фон градиентом дам. Фотку человека дам. Нужно с фотки удалить фон, затем наложить на фон и добавить два элемента.",
        budget: "1000 ₽",
        languageHint: "ru"
      })
    ]);

    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.off_topic).toBe(1);
  });

  it("rejects feedback-derived AI storyboard and media-licensing photo editor noise", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/ai-storyboard",
        url: "https://example.com/jobs/ai-storyboard",
        title: "Ищу специалиста по AI-генерации изображений для срочного проекта",
        body:
          "Задача: подготовить раскадровки для рекламных роликов на основе брендбука, мудбордов и подробного описания каждого кадра и сцены. Нужна цветокоррекция фото и генерация изображений.",
        languageHint: "ru"
      }),
      rawWebhookLead({
        externalId: "webhook/media-license-photo-editor",
        url: "https://example.com/jobs/media-license-photo-editor",
        title: "Photo Editor",
        body:
          "Seeking a photo editor to identify and license compelling images and video for editorial features, collaborate with the media product team, and maintain asset libraries.",
        languageHint: "en"
      })
    ]);

    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.off_topic).toBe(2);
  });

  it("keeps AI-assisted photo retouching leads as auto-post candidates", () => {
    const result = diagnosticsFor([
      rawWebhookLead({
        externalId: "webhook/ai-photo-retouch",
        url: "https://example.com/jobs/ai-photo-retouch",
        title: "Ретушер предметной фотографии и AI визуализатор",
        body: "Удаленная вакансия: ретушь и обработка фото товара, цветокоррекция и аккуратная AI-визуализация.",
        budget: "1200 USD",
        languageHint: "ru"
      })
    ]);

    expect(result.totals.candidates).toBe(1);
    expect(result.totals.rejectedByReason.off_topic).toBe(0);
  });

  it("keeps webhook automation leads fresh by ingest time when postedAt is missing", () => {
    const [lead] = normalizeWebhookIngestPayload({
      title: "Photo retoucher needed for ecommerce catalog",
      body: "Need photo retouching, color correction and background cleanup for product photos.",
      budget: "$120",
      sourceId: "external-webhook-ingest",
      externalId: "automation/no-date-1",
      languageHint: "en"
    });

    expect(lead.metadata?.postedAtKnown).toBe(true);
    expect(lead.metadata?.postedAtSource).toBe("ingested_at");
  });

  it("can preserve unknown webhook dates for archive imports", () => {
    const [lead] = normalizeWebhookIngestPayload(
      {
        title: "Photo retoucher needed for ecommerce catalog",
        body: "Need photo retouching, color correction and background cleanup for product photos.",
        sourceId: "external-webhook-ingest",
        externalId: "automation/archive-no-date-1",
        languageHint: "en"
      },
      { assumeMissingDateFresh: false }
    );

    const result = diagnosticsFor([lead]);

    expect(lead.metadata?.postedAtKnown).toBe(false);
    expect(lead.metadata?.postedAtSource).toBe("ingested_at_unknown");
    expect(result.totals.candidates).toBe(0);
    expect(result.totals.rejectedByReason.unknown_date).toBe(1);
  });

  it("reports fresh lead inventory separately from sendable candidates", () => {
    const store = new LeadStore();
    const [sendable, announced, claimed] = store.upsertRaw([
      rawWebhookLead({ externalId: "webhook/sendable", url: "https://example.com/jobs/sendable" }),
      rawWebhookLead({ externalId: "webhook/announced", url: "https://example.com/jobs/announced" }),
      rawWebhookLead({ externalId: "webhook/claimed", url: "https://example.com/jobs/claimed" })
    ]);

    store.markAnnounced(announced.id);
    store.updateStatus(claimed.id, "claimed");

    const result = buildAutoPostDiagnostics(store.list({ unannounced: true, minScore: 0 }), {
      minScore: 35,
      includeDemo: false,
      includeUnknownDates: false,
      maxAgeHours: 72,
      sampleLimit: 5,
      nowMs,
      inventoryLeads: store.list({ minScore: 0 })
    });

    expect(sendable).toBeDefined();
    expect(result.totals.candidates).toBe(1);
    expect(result.inventory.fresh).toBe(3);
    expect(result.inventory.freshAnnounced).toBe(1);
    expect(result.inventory.freshUnannounced).toBe(2);
    expect(result.inventory.freshByStatus.new).toBe(2);
    expect(result.inventory.freshByStatus.claimed).toBe(1);
    expect(result.inventory.freshBySource["external-webhook-ingest"]).toBe(3);
    expect(result.inventory.freshUnannouncedBySource["external-webhook-ingest"]).toBe(2);
    expect(result.inventory.freshAnnouncedBySource["external-webhook-ingest"]).toBe(1);
    expect(result.inventory.freshQualified).toBe(3);
    expect(result.inventory.freshQualifiedAnnounced).toBe(1);
    expect(result.inventory.freshQualifiedUnannounced).toBe(2);
    expect(result.inventory.freshQualifiedSendable).toBe(1);
    expect(result.inventory.freshQualifiedByStatus.new).toBe(2);
    expect(result.inventory.freshQualifiedByStatus.claimed).toBe(1);
    expect(result.inventory.freshQualifiedBySource["external-webhook-ingest"]).toBe(3);
    expect(result.inventory.freshQualifiedUnannouncedBySource["external-webhook-ingest"]).toBe(2);
    expect(result.inventory.freshQualifiedAnnouncedBySource["external-webhook-ingest"]).toBe(1);
    expect(result.inventory.freshQualifiedSendableBySource["external-webhook-ingest"]).toBe(1);
  });

  it("builds unannounced preview without already announced qualified leads", () => {
    const store = new LeadStore();
    const [sendable, announced] = store.upsertRaw([
      rawWebhookLead({
        externalId: "webhook/preview-sendable",
        url: "https://example.com/jobs/preview-sendable"
      }),
      rawWebhookLead({
        externalId: "webhook/preview-announced",
        url: "https://example.com/jobs/preview-announced"
      })
    ]);

    store.markAnnounced(announced.id);

    const allPreview = buildAutoPostPreview(store.list({ minScore: 0 }), {
      minScore: 35,
      includeDemo: false,
      includeUnknownDates: false,
      maxAgeHours: 72,
      limit: 10,
      sourceId: "external-webhook-ingest",
      nowMs
    });
    const unannouncedPreview = buildAutoPostPreview(store.list({ minScore: 0 }), {
      minScore: 35,
      includeDemo: false,
      includeUnknownDates: false,
      maxAgeHours: 72,
      limit: 10,
      sourceId: "external-webhook-ingest",
      unannounced: true,
      nowMs
    });

    expect(allPreview.total).toBe(2);
    expect(unannouncedPreview.total).toBe(1);
    expect(unannouncedPreview.items[0]?.id).toBe(sendable.id);
    expect(unannouncedPreview.items.map((lead) => lead.id)).not.toContain(announced.id);
  });
});
