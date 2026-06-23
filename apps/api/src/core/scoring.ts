import type { LeadLanguage } from "../types.js";
import { detectLanguage, normalizeSearchText } from "./language.js";

type WeightedTerm = {
  term: string;
  points: number;
  reason: string;
  tag?: string;
};

const positiveTerms: WeightedTerm[] = [
  { term: "ретуш", points: 34, reason: "прямое упоминание ретуши", tag: "retouch" },
  { term: "ретушер", points: 34, reason: "ищут ретушера", tag: "retoucher" },
  { term: "обработка фото", points: 26, reason: "обработка фото", tag: "photo-editing" },
  { term: "обработка фотограф", points: 26, reason: "обработка фотографий", tag: "photo-editing" },
  { term: "обработать фото", points: 24, reason: "обработка фото", tag: "photo-editing" },
  { term: "обработать фотограф", points: 24, reason: "обработка фотографии", tag: "photo-editing" },
  { term: "обработать старое фото", points: 24, reason: "обработка фото", tag: "photo-editing" },
  { term: "старое фото", points: 20, reason: "восстановление старого фото", tag: "restoration" },
  { term: "восстановить фото", points: 22, reason: "восстановление фото", tag: "restoration" },
  { term: "улучшить фото", points: 20, reason: "улучшение фото", tag: "photo-editing" },
  { term: "улучшить качество фотографии", points: 22, reason: "улучшение фотографии", tag: "photo-editing" },
  { term: "удалить блик", points: 20, reason: "ретушь бликов", tag: "cleanup" },
  { term: "убрать блик", points: 20, reason: "ретушь бликов", tag: "cleanup" },
  { term: "убрать фон", points: 18, reason: "удаление фона", tag: "background-removal" },
  { term: "удалить фон", points: 18, reason: "удаление фона", tag: "background-removal" },
  { term: "заменить фон", points: 18, reason: "замена фона", tag: "background-removal" },
  { term: "замена фона", points: 18, reason: "замена фона", tag: "background-removal" },
  { term: "обтравка", points: 20, reason: "обтравка фото", tag: "background-removal" },
  { term: "обтравить", points: 20, reason: "обтравка фото", tag: "background-removal" },
  { term: "реставрация фото", points: 22, reason: "реставрация фото", tag: "restoration" },
  { term: "отреставрировать фото", points: 22, reason: "реставрация фото", tag: "restoration" },
  { term: "убрать предмет", points: 18, reason: "удаление предмета", tag: "cleanup" },
  { term: "удалить предмет", points: 18, reason: "удаление предмета", tag: "cleanup" },
  { term: "убрать объект", points: 18, reason: "удаление объекта", tag: "cleanup" },
  { term: "удалить объект", points: 18, reason: "удаление объекта", tag: "cleanup" },
  { term: "цветокоррекц", points: 18, reason: "цветокоррекция фото", tag: "color" },
  { term: "предметная", points: 18, reason: "предметная съемка", tag: "ecommerce" },
  { term: "каталожная ретушь", points: 18, reason: "каталожная ретушь", tag: "ecommerce" },
  { term: "ретушь катал", points: 18, reason: "каталожная ретушь", tag: "ecommerce" },
  { term: "обработка каталог", points: 18, reason: "каталожная обработка фото", tag: "ecommerce" },
  { term: "каталог", points: 6, reason: "каталог", tag: "ecommerce" },
  { term: "портрет", points: 14, reason: "портретная ретушь", tag: "portrait" },
  { term: "фотошоп", points: 10, reason: "Photoshop-задача", tag: "photoshop" },
  { term: "обработка изображ", points: 24, reason: "обработка изображений", tag: "photo-editing" },
  { term: "изображен", points: 6, reason: "задача с изображениями", tag: "photo-editing" },
  { term: "картин", points: 6, reason: "задача с изображениями", tag: "photo-editing" },
  { term: "карточк товаров", points: 12, reason: "карточки товаров", tag: "ecommerce" },
  { term: "skin retouch", points: 34, reason: "skin retouching", tag: "portrait" },
  { term: "photo retouch", points: 34, reason: "photo retouching", tag: "retouch" },
  { term: "retoucher", points: 30, reason: "retoucher needed", tag: "retoucher" },
  { term: "retuszer", points: 30, reason: "польская заявка на ретушера", tag: "retoucher" },
  { term: "retusz", points: 28, reason: "польская заявка на ретушь", tag: "retouch" },
  { term: "retusz zdjec", points: 30, reason: "польская заявка на ретушь фото", tag: "retouch" },
  { term: "retusz zdjęć", points: 30, reason: "польская заявка на ретушь фото", tag: "retouch" },
  { term: "edycja zdjęć", points: 24, reason: "польская заявка на обработку фото", tag: "photo-editing" },
  { term: "photo editor", points: 24, reason: "photo editor request", tag: "photo-editing" },
  { term: "photo restoration", points: 24, reason: "photo restoration", tag: "restoration" },
  { term: "photo enhancement", points: 20, reason: "photo enhancement", tag: "photo-editing" },
  { term: "enhance photo", points: 18, reason: "photo enhancement", tag: "photo-editing" },
  { term: "photo", points: 6, reason: "photo task", tag: "photo-editing" },
  { term: "picture", points: 6, reason: "picture task", tag: "photo-editing" },
  { term: "product photo", points: 20, reason: "product photo editing", tag: "ecommerce" },
  { term: "background removal", points: 18, reason: "background removal", tag: "background-removal" },
  { term: "background cleanup", points: 18, reason: "background cleanup", tag: "background-removal" },
  { term: "background clean-up", points: 18, reason: "background cleanup", tag: "background-removal" },
  { term: "color correction", points: 16, reason: "color correction", tag: "color" },
  { term: "colour balancing", points: 14, reason: "color balancing", tag: "color" },
  { term: "colour correction", points: 16, reason: "color correction", tag: "color" },
  { term: "ecommerce", points: 18, reason: "ecommerce images", tag: "ecommerce" },
  { term: "wedding photo", points: 14, reason: "wedding photo editing", tag: "wedding" },
  { term: "photoshop", points: 12, reason: "Photoshop task", tag: "photoshop" },
  { term: "edit out", points: 18, reason: "remove/edit request", tag: "cleanup" },
  { term: "remove object", points: 16, reason: "object/person removal", tag: "cleanup" },
  { term: "remove person", points: 16, reason: "object/person removal", tag: "cleanup" },
  { term: "remove people", points: 16, reason: "object/person removal", tag: "cleanup" },
  { term: "remove background", points: 16, reason: "background removal", tag: "background-removal" },
  { term: "remove blemish", points: 16, reason: "skin cleanup", tag: "cleanup" },
  { term: "remove dust", points: 16, reason: "dust cleanup", tag: "cleanup" },
  { term: "remove scratches", points: 16, reason: "scratch cleanup", tag: "cleanup" },
  { term: "remove glare", points: 16, reason: "glare cleanup", tag: "cleanup" },
  { term: "remove reflection", points: 16, reason: "reflection cleanup", tag: "cleanup" },
  { term: "remove bracelets", points: 16, reason: "object/person removal", tag: "cleanup" },
  { term: "remove necklace", points: 16, reason: "object/person removal", tag: "cleanup" },
  { term: "fix background", points: 18, reason: "background fix", tag: "background-removal" },
  { term: "will pay", points: 14, reason: "paid request", tag: "paid" },
  { term: "will tip", points: 14, reason: "tip mentioned", tag: "paid" },
  { term: "can tip", points: 14, reason: "tip mentioned", tag: "paid" },
  { term: "tip", points: 10, reason: "tip mentioned", tag: "paid" },
  { term: "paid", points: 10, reason: "paid request", tag: "paid" },
  { term: "оплачу", points: 12, reason: "оплачиваемая заявка", tag: "paid" },
  { term: "оплата", points: 8, reason: "упомянута оплата", tag: "paid" },
  { term: "бюджет", points: 8, reason: "упомянут бюджет", tag: "budget" }
];

const urgencyTerms: WeightedTerm[] = [
  { term: "срочно", points: 10, reason: "срочная заявка", tag: "urgent" },
  { term: "сегодня", points: 8, reason: "дедлайн сегодня", tag: "urgent" },
  { term: "asap", points: 10, reason: "ASAP deadline", tag: "urgent" },
  { term: "today", points: 8, reason: "deadline today", tag: "urgent" },
  { term: "urgent", points: 8, reason: "urgent request", tag: "urgent" }
];

const negativeTerms: WeightedTerm[] = [
  { term: "video editing", points: -22, reason: "видео вместо фото" },
  { term: "video editor", points: -26, reason: "видео вместо фото" },
  { term: "video and photo editor", points: -30, reason: "смешанная video/photo роль" },
  { term: "reels & photo editor", points: -30, reason: "Reels/video вместо ретуши" },
  { term: "photographer needed", points: -60, reason: "ищут фотографа, не ретушера" },
  { term: "professional photographer", points: -45, reason: "фотосъемка вместо ретуши" },
  { term: "photographer for", points: -45, reason: "фотосъемка вместо ретуши" },
  { term: "product photography", points: -30, reason: "product photography/listing вместо ретуши" },
  { term: "portrait photography", points: -45, reason: "фотосъемка вместо ретуши" },
  { term: "need a photographer", points: -60, reason: "ищут фотографа, не ретушера" },
  { term: "just take the photo", points: -55, reason: "нужно сфотографировать, не ретушировать" },
  { term: "no special skills or editing required", points: -55, reason: "не нужна обработка фото" },
  { term: "photo needed", points: -25, reason: "нужно фото/съемка, не ретушь" },
  { term: "male model", points: -35, reason: "ищут модель, не ретушера" },
  { term: "model to showcase", points: -35, reason: "ищут модель, не ретушера" },
  { term: "монтаж видео", points: -22, reason: "видео вместо фото" },
  { term: "logo design", points: -16, reason: "дизайн логотипа, не ретушь" },
  { term: "logo replacement", points: -36, reason: "замена логотипа/брендинга вместо ретуши" },
  { term: "old logos", points: -26, reason: "замена логотипа/брендинга вместо ретуши" },
  { term: "logo mockup", points: -30, reason: "mockup/брендинг вместо ретуши" },
  { term: "mockup", points: -22, reason: "mockup/дизайн вместо ретуши" },
  { term: "livery", points: -45, reason: "vehicle livery/брендинг вместо ретуши" },
  { term: "vehicle branding", points: -38, reason: "брендинг транспорта вместо ретуши" },
  { term: "branding", points: -16, reason: "брендинг вместо ретуши" },
  { term: "graphic designer", points: -24, reason: "графический дизайн вместо ретуши" },
  { term: "thumbnail", points: -28, reason: "обложка/thumbnail вместо ретуши" },
  { term: "tattoo", points: -10, reason: "вероятно нерелевантная Photoshop-задача" },
  { term: "smm", points: -22, reason: "маркетинг вместо ретуши" },
  { term: "продвижение", points: -18, reason: "маркетинг вместо ретуши" },
  { term: "скам", points: -70, reason: "помечено как скам" },
  { term: "scam", points: -70, reason: "помечено как скам" },
  { term: "wordpress", points: -22, reason: "сайт вместо ретуши" },
  { term: "website images", points: -18, reason: "контент для сайта вместо ретуши" },
  { term: "сайт", points: -16, reason: "сайт вместо ретуши" },
  { term: "linkedin", points: -20, reason: "соцсети вместо ретуши" },
  { term: "чертеж", points: -24, reason: "чертежи вместо ретуши" },
  { term: "3d", points: -32, reason: "3D-моделирование вместо ретуши" },
  { term: "3д", points: -18, reason: "3D-визуализация вместо ретуши" },
  { term: "3d модел", points: -38, reason: "3D-моделирование вместо ретуши" },
  { term: "3d печат", points: -38, reason: "3D-печать вместо ретуши" },
  { term: "3d-фигур", points: -38, reason: "3D-фигурка вместо ретуши" },
  { term: "stl", points: -34, reason: "STL-модель вместо ретуши" },
  { term: "моделлер", points: -30, reason: "3D-моделлер вместо ретуши" },
  { term: "модельки майнкрафт", points: -50, reason: "Minecraft-модели вместо ретуши" },
  { term: "майнкрафт", points: -45, reason: "Minecraft-модели вместо ретуши" },
  { term: "гекоклиб", points: -35, reason: "игровые модели вместо ретуши" },
  { term: "визуализац", points: -18, reason: "визуализация вместо ретуши" },
  { term: "авито", points: -26, reason: "креативы для объявлений, не ретушь" },
  { term: "креатив", points: -16, reason: "рекламные креативы вместо ретуши" },
  { term: "баннер", points: -16, reason: "баннеры вместо ретуши" },
  { term: "логотип", points: -14, reason: "логотип вместо ретуши" },
  { term: "презентац", points: -34, reason: "презентация вместо ретуши" },
  { term: "презу", points: -30, reason: "презентация вместо ретуши" },
  { term: "инфографик", points: -28, reason: "инфографика вместо ретуши" },
  { term: "product listing", points: -46, reason: "карточки/listing вместо ретуши" },
  { term: "product listings", points: -46, reason: "карточки/listing вместо ретуши" },
  { term: "amazon listing", points: -46, reason: "карточки marketplace вместо ретуши" },
  { term: "seller account", points: -55, reason: "аккаунт продавца вместо ретуши" },
  { term: "suspended seller account", points: -70, reason: "аккаунт продавца вместо ретуши" },
  { term: "authenticity complaints", points: -45, reason: "апелляция marketplace вместо ретуши" },
  { term: "plan of action", points: -35, reason: "апелляция marketplace вместо ретуши" },
  { term: "flipkart", points: -32, reason: "marketplace listing вместо ретуши" },
  { term: "seo-friendly", points: -30, reason: "SEO/listing вместо ретуши" },
  { term: "seo friendly", points: -30, reason: "SEO/listing вместо ретуши" },
  { term: "seo", points: -18, reason: "SEO вместо ретуши" },
  { term: "product descriptions", points: -38, reason: "описания товара вместо ретуши" },
  { term: "competitive prices", points: -30, reason: "настройка карточек товара вместо ретуши" },
  { term: "platform guidelines", points: -28, reason: "marketplace listing вместо ретуши" },
  { term: "создать карточку товара", points: -32, reason: "дизайн карточки товара вместо ретуши" },
  { term: "карточку товара", points: -26, reason: "дизайн карточки товара вместо ретуши" },
  { term: "маркетплейс", points: -18, reason: "маркетплейс-дизайн вместо ретуши" },
  { term: "album design", points: -45, reason: "дизайн альбома вместо ретуши" },
  { term: "press-ready", points: -30, reason: "дизайн/верстка вместо ретуши" },
  { term: "typography", points: -25, reason: "дизайн/верстка вместо ретуши" },
  { term: "layout", points: -18, reason: "дизайн/верстка вместо ретуши" },
  { term: "дополнительные слайды", points: -24, reason: "слайды вместо ретуши" },
  { term: "продающие дизайнерские", points: -22, reason: "дизайн карточки вместо ретуши" },
  { term: "фотосесс", points: -48, reason: "фотосъемка вместо ретуши" },
  { term: "провести съем", points: -38, reason: "фотосъемка вместо ретуши" },
  { term: "что именно снимать", points: -32, reason: "фотосъемка вместо ретуши" },
  { term: "нужен фотограф", points: -80, reason: "ищут фотографа, не ретушера" },
  { term: "нужна фотограф", points: -80, reason: "ищут фотографа, не ретушера" },
  { term: "требуется фотограф", points: -80, reason: "ищут фотографа, не ретушера" },
  { term: "фотограф на съем", points: -80, reason: "фотосъемка вместо ретуши" },
  { term: "фотограф на съём", points: -80, reason: "фотосъемка вместо ретуши" },
  { term: "репортажная съем", points: -55, reason: "фотосъемка вместо ретуши" },
  { term: "репортажная съём", points: -55, reason: "фотосъемка вместо ретуши" },
  { term: "нужны видеограф", points: -70, reason: "ищут видеографа, не ретушера" },
  { term: "видеограф", points: -40, reason: "видеосъемка вместо ретуши" },
  { term: "вокал", points: -90, reason: "вокал вместо ретуши" },
  { term: "вокалист", points: -90, reason: "вокал вместо ретуши" },
  { term: "reels", points: -20, reason: "видео-контент вместо ретуши" },
  { term: "shorts", points: -20, reason: "видео-контент вместо ретуши" },
  { term: "яндекс картах", points: -22, reason: "контент для карт вместо ретуши" },
  { term: "майл-рассыл", points: -45, reason: "email-рассылка вместо ретуши" },
  { term: "email-рассыл", points: -45, reason: "email-рассылка вместо ретуши" },
  { term: "сервис рассыл", points: -35, reason: "email-рассылка вместо ретуши" },
  { term: "html письм", points: -28, reason: "email-рассылка вместо ретуши" },
  { term: "досборк каталога", points: -24, reason: "сборка каталога вместо ретуши" },
  { term: "сборк каталога", points: -24, reason: "сборка каталога вместо ретуши" },
  { term: "верстк каталога", points: -24, reason: "верстка каталога вместо ретуши" },
  { term: "без дополнительный ретуши", points: -80, reason: "ретушь не требуется" },
  { term: "без дополнительной ретуши", points: -80, reason: "ретушь не требуется" },
  { term: "полиграф", points: -24, reason: "полиграфия/верстка вместо ретуши" },
  { term: "готовыми макетами", points: -24, reason: "работа с макетами вместо ретуши" },
  { term: "ai креатор", points: -60, reason: "AI-креатор вместо классической ретуши" },
  { term: "ии креатор", points: -60, reason: "AI-креатор вместо классической ретуши" },
  { term: "с помощью ai", points: -40, reason: "генеративный AI вместо ретуши" },
  { term: "создание и обработка фото с помощью ai", points: -60, reason: "генеративный AI вместо ретуши" },
  { term: "ai-ретушер", points: -60, reason: "AI-ретушер вместо классической ретуши" },
  { term: "ai- ретушер", points: -60, reason: "AI-ретушер вместо классической ретуши" },
  { term: "ai ретушер", points: -60, reason: "AI-ретушер вместо классической ретуши" },
  { term: "ai визуализатор", points: -60, reason: "AI-визуализация вместо классической ретуши" },
  { term: "ии визуализатор", points: -60, reason: "AI-визуализация вместо классической ретуши" },
  { term: "ретушер-продавец", points: -85, reason: "продавец вместо ретушера" },
  { term: "ретушер продавец", points: -85, reason: "продавец вместо ретушера" },
  { term: "детский парк", points: -60, reason: "развлекательная точка вместо ретуши" },
  { term: "видеомейкер", points: -40, reason: "видео вместо фото" },
  { term: "video maker", points: -40, reason: "видео вместо фото" },
  { term: "age-progression", points: -45, reason: "генеративная возрастная трансформация вместо ретуши" },
  { term: "age progression", points: -45, reason: "генеративная возрастная трансформация вместо ретуши" },
  { term: "замена одежды", points: -35, reason: "генеративная замена одежды вместо ретуши" },
  { term: "нейросет", points: -35, reason: "генеративный AI вместо ретуши" },
  { term: "midjourney", points: -24, reason: "генеративный AI вместо ретуши" },
  { term: "ищу работу ретушер", points: -45, reason: "сам ретушер ищет работу" },
  { term: "ищу заказы", points: -35, reason: "самореклама исполнителя" },
  { term: "принимаю заказы", points: -35, reason: "самореклама исполнителя" },
  { term: "сделаю ретуш", points: -32, reason: "самореклама исполнителя" },
  { term: "оказываю услуги", points: -28, reason: "самореклама исполнителя" },
  { term: "мои услуги", points: -24, reason: "самореклама исполнителя" }
];

const strongRetouchSignals = [
  "ретуш",
  "ретушер",
  "обработка фото",
  "обработка фотограф",
  "обработать фото",
  "обработать фотограф",
  "обработать старое фото",
  "старое фото",
  "восстановить фото",
  "улучшить фото",
  "улучшить качество фотографии",
  "удалить блик",
  "убрать блик",
  "убрать фон",
  "удалить фон",
  "заменить фон",
  "замена фона",
  "обтравка",
  "обтравить",
  "реставрация фото",
  "отреставрировать фото",
  "убрать предмет",
  "удалить предмет",
  "убрать объект",
  "удалить объект",
  "цветокоррекц",
  "предметная ретушь",
  "каталожная ретушь",
  "ретушь катал",
  "обработка каталог",
  "skin retouch",
  "photo retouch",
  "retoucher",
  "retuszer",
  "retusz",
  "retusz zdjec",
  "retusz zdjęć",
  "edycja zdjęć",
  "photo editor",
  "photo restoration",
  "photo enhancement",
  "enhance photo",
  "product photo",
  "background removal",
  "background cleanup",
  "background clean-up",
  "color correction",
  "colour balancing",
  "colour correction",
  "wedding photo",
  "edit out",
  "remove object",
  "remove person",
  "remove people",
  "remove background",
  "remove blemish",
  "remove dust",
  "remove scratches",
  "remove glare",
  "remove reflection",
  "remove bracelets",
  "remove necklace",
  "fix background",
  "cleanup"
];

const aiAssistedRetouchContextPattern =
  /(?:фото|фотограф|изображ|картин|портрет|кожа|предмет|каталог|\bphotos?\b|\bimages?\b|\bpictures?\b|\bportrait\b|\bskin\b|\bproduct\b|\becommerce\b)/i;
const conditionalAiNoiseTerms = new Set([
  "ai креатор",
  "ии креатор",
  "с помощью ai",
  "создание и обработка фото с помощью ai",
  "ai-ретушер",
  "ai- ретушер",
  "ai ретушер",
  "ai визуализатор",
  "ии визуализатор",
  "нейросет",
  "midjourney"
]);

const directRetoucherRoleTitlePattern =
  /^\s*(?:(?:главн|ведущ|senior|middle|junior|младш)[а-яa-z-]*\s+)?(?:ретушер|photo retoucher|retoucher|retuszer)(?=$|[\s:.,/()-])/i;

export interface ScoreResult {
  language: LeadLanguage;
  normalizedText: string;
  score: number;
  reasons: string[];
  tags: string[];
}

export function scoreLead(input: {
  title: string;
  body: string;
  budget?: string;
  deadline?: string;
  languageHint?: LeadLanguage;
}): ScoreResult {
  const rawText = `${input.title}\n${input.body}\n${input.budget ?? ""}\n${input.deadline ?? ""}`;
  const normalizedText = normalizeSearchText(rawText);
  const language = detectLanguage(rawText, input.languageHint);
  const reasons: string[] = [];
  const tags = new Set<string>();
  let score = 8;
  const hasStrongRetouchSignal = strongRetouchSignals.some((term) => normalizedText.includes(term));
  const hasAiAssistedRetouchContext = hasStrongRetouchSignal && aiAssistedRetouchContextPattern.test(normalizedText);

  for (const term of [...positiveTerms, ...urgencyTerms, ...negativeTerms]) {
    if (normalizedText.includes(term.term)) {
      if (conditionalAiNoiseTerms.has(term.term) && hasAiAssistedRetouchContext) {
        continue;
      }

      score += term.points;
      reasons.push(term.reason);
      if (term.tag) {
        tags.add(term.tag);
      }
    }
  }

  if (input.budget && /(\d|₽|\$|€|руб|usd|eur)/i.test(input.budget)) {
    score += 8;
    reasons.push("есть бюджет или ставка");
    tags.add("budget");
  }

  if (input.deadline) {
    score += 5;
    reasons.push("указан дедлайн");
    tags.add("deadline");
  }

  if (/ретуш[её]р/.test(normalizedText) && /фотосесс/.test(normalizedText) && /(обработ|ретуш)/.test(normalizedText)) {
    score += 20;
    reasons.push("ретушь готовых фотосессий");
    tags.add("retouch");
  }

  if (directRetoucherRoleTitlePattern.test(normalizeSearchText(input.title))) {
    score += 30;
    reasons.push("прямая вакансия ретушера в заголовке");
    tags.add("retoucher");
    tags.add("retouch");
  }

  if (language === "ru") {
    tags.add("ru");
  }

  if (language === "en") {
    tags.add("en");
  }

  const boundedScore = Math.max(0, Math.min(hasStrongRetouchSignal ? 100 : 30, score));

  return {
    language,
    normalizedText,
    score: boundedScore,
    reasons: reasons.length > 0 ? reasons : ["мало сигналов, нужна ручная проверка"],
    tags: [...tags]
  };
}
