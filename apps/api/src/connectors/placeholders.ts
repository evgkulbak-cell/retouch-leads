import type { SourceDescriptor } from "../types.js";

export const plannedSources: SourceDescriptor[] = [
  {
    id: "telegram-watchlist",
    title: "Telegram watchlist",
    kind: "telegram",
    languages: ["ru"],
    enabled: false,
    method: "Bot API или ручной импорт из каналов, где есть разрешенный доступ",
    notes: "Нужен список каналов/чатов и понимание, где бот может легально читать сообщения."
  },
  {
    id: "reddit-photoshoprequest-paused",
    title: "Reddit PhotoshopRequest",
    kind: "watchlist",
    languages: ["en"],
    enabled: false,
    method: "Public Atom/RSS feed, optional Reddit Data API later",
    notes: "Отключено из основной ленты: качество заявок нестабильное, много конкурсов в комментариях и AI-ответов."
  },
  {
    id: "vk-public-watchlist",
    title: "VK public watchlist",
    kind: "watchlist",
    languages: ["ru"],
    enabled: false,
    method: "VK API для открытых сообществ при наличии разрешенного доступа",
    notes: "Ищем только публичные посты и не собираем личные сообщения."
  },
  {
    id: "freelancer-projects-abroad",
    title: "Freelancer projects для зарубежных учеников",
    kind: "official_api",
    languages: ["en"],
    enabled: false,
    method: "Freelancer public projects API",
    notes: "Отключено для РФ: площадка ограничивает пользователей, находящихся в России. Можно вернуть отдельным EN-фильтром для учеников за границей."
  },
  {
    id: "upwork-approved-api-direct",
    title: "Upwork direct API",
    kind: "marketplace",
    languages: ["en"],
    enabled: false,
    method: "Официальный API / approved application",
    notes: "Feed-слой уже подключен как upwork-photo-jobs. Прямой GraphQL API можно добавить после получения approved API key."
  },
  {
    id: "instagram-social-monitoring",
    title: "Instagram/social monitoring",
    kind: "manual",
    languages: ["ru", "en"],
    enabled: false,
    method: "Ручной или automation-мост через /admin/import или /admin/ingest/leads",
    notes: "Открытые и личные соцсети не парсим напрямую без разрешенного доступа; рабочий путь - event ingest после ручного/automation отбора."
  }
];
