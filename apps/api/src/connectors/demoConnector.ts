import type { LeadConnector } from "./types.js";

const now = Date.now();

export const demoConnector: LeadConnector = {
  source: {
    id: "demo-feed",
    title: "Демо-лента",
    kind: "manual",
    languages: ["ru", "en"],
    enabled: true,
    method: "Локальные примеры без внешних запросов",
    notes: "Нужна для проверки кабинета, скоринга и статусов до подключения реальных источников."
  },
  async collect() {
    return [
      {
        sourceId: "demo-feed",
        externalId: "ru-portrait-001",
        title: "Нужен ретушер для портретной серии",
        body: "10 портретов, кожа, цвет, аккуратная журнальная ретушь без пластика. Желательно показать до/после.",
        url: "https://example.com/jobs/ru-portrait-001?utm_source=test",
        author: "Фотограф Анна",
        budget: "8 000 ₽",
        deadline: "до пятницы",
        postedAt: new Date(now - 1000 * 60 * 25).toISOString(),
        languageHint: "ru"
      },
      {
        sourceId: "demo-feed",
        externalId: "en-ecommerce-002",
        title: "Product photo retouching for ecommerce catalog",
        body: "Need clean background, dust removal, color matching for 45 product photos. Photoshop workflow preferred.",
        url: "https://example.com/jobs/en-ecommerce-002",
        author: "Studio buyer",
        budget: "$180",
        deadline: "next week",
        postedAt: new Date(now - 1000 * 60 * 90).toISOString(),
        languageHint: "en"
      },
      {
        sourceId: "demo-feed",
        externalId: "ru-catalog-003",
        title: "Предметная ретушь для маркетплейса",
        body: "Нужно обработать 70 фото косметики: фон, пыль, цвет, легкая пластика упаковки. Есть ТЗ.",
        url: "https://example.com/jobs/ru-catalog-003",
        author: "Бренд косметики",
        budget: "по договоренности",
        postedAt: new Date(now - 1000 * 60 * 180).toISOString(),
        languageHint: "ru"
      },
      {
        sourceId: "demo-feed",
        externalId: "en-urgent-004",
        title: "ASAP portrait skin retouch needed today",
        body: "Five portraits need natural skin retouching and color correction today. Please send portfolio.",
        url: "https://example.com/jobs/en-urgent-004",
        author: "Freelance photographer",
        budget: "$75",
        deadline: "today",
        postedAt: new Date(now - 1000 * 60 * 220).toISOString(),
        languageHint: "en"
      },
      {
        sourceId: "demo-feed",
        externalId: "bad-video-005",
        title: "Video editing for reels",
        body: "Need video editing and subtitles for Instagram reels, no photo retouching.",
        url: "https://example.com/jobs/bad-video-005",
        author: "Content manager",
        budget: "$50",
        postedAt: new Date(now - 1000 * 60 * 400).toISOString(),
        languageHint: "en"
      }
    ];
  }
};

