import { describe, expect, it } from "vitest";
import {
  buildTelegramRequests,
  extractTelegramRetouchSegments,
  isRelevantTelegramRetouchLead,
  normalizeTelegramChannel,
  telegramFocusedKeywordChannels,
  telegramFocusedKeywordQueries,
  telegramKeywordChannels,
  telegramKeywordQueries,
  telegramPublicChannels
} from "./telegramPublicConnector.js";
import type { RawLead } from "../types.js";

function rawTelegramLead(body: string): RawLead {
  return {
    sourceId: "telegram-public-watchlist",
    externalId: "channel/1",
    title: "Telegram-заявка",
    body,
    url: "https://t.me/channel/1",
    postedAt: new Date().toISOString(),
    languageHint: "ru",
    metadata: {
      source: "telegram",
      channel: "channel",
      postedAtKnown: true
    }
  };
}

describe("telegram public connector configuration", () => {
  it("includes vetted retouch keyword channels and #ретушер by default", () => {
    expect(telegramKeywordChannels()).toEqual(
      expect.arrayContaining([
        "myeventhunter",
        "designerworkchat",
        "mirkreatorovjob",
        "metaboxwork",
        "SearchDesignerr",
        "pnshygf",
        "uidesingn"
      ])
    );
    expect(telegramKeywordQueries()).toContain("#ретушер");
    expect(telegramFocusedKeywordChannels()).toEqual(
      expect.arrayContaining([
        "freelanceoffer",
        "FreelancehuntProjects",
        "seaofwork",
        "workDesignIT",
        "hyperappstore",
        "freten",
        "sova_freelance"
      ])
    );
    expect(telegramFocusedKeywordQueries()).toEqual(
      expect.arrayContaining(["#ретушер", "ретушер", "обработка фото", "фотошоп", "цветокоррекция"])
    );
    expect(telegramKeywordQueries()).toEqual(
      expect.arrayContaining([
        "#ретушь",
        "ретушь фото",
        "ретушь каталога",
        "обработать фото",
        "убрать фон",
        "заменить фон",
        "реставрация фото",
        "обтравка фото"
      ])
    );
  });

  it("normalizes Telegram channel names from handles and URLs", () => {
    expect(normalizeTelegramChannel("@myeventhunter")).toBe("myeventhunter");
    expect(normalizeTelegramChannel("https://t.me/s/metaboxwork?q=ретушер")).toBe("metaboxwork");
    expect(normalizeTelegramChannel("bad")).toBeUndefined();
  });

  it("keeps default channels and appends extra channels", () => {
    const channels = telegramPublicChannels({
      TELEGRAM_PUBLIC_EXTRA_CHANNELS: "@newRetouchJobs, https://t.me/s/metaboxwork, @newRetouchJobs"
    });

    expect(channels).toContain("vakansi_rus");
    expect(channels).toContain("newRetouchJobs");
    expect(channels).toContain("metaboxwork");
    expect(channels.filter((channel) => channel === "newRetouchJobs")).toHaveLength(1);
  });

  it("allows overriding channels and keyword queries for focused tests or deployments", () => {
    const env = {
      TELEGRAM_PUBLIC_CHANNELS: "@first, second",
      TELEGRAM_KEYWORD_CHANNELS: "https://t.me/s/third",
      TELEGRAM_KEYWORD_QUERIES: "#ретушер, photo retouch",
      TELEGRAM_FOCUSED_KEYWORD_CHANNELS: "second, third",
      TELEGRAM_FOCUSED_KEYWORD_QUERIES: "#ретушер, ретушь"
    };

    expect(telegramPublicChannels(env)).toEqual(["first", "second"]);
    expect(telegramKeywordChannels(env)).toEqual(["third"]);
    expect(telegramKeywordQueries(env)).toEqual(["#ретушер", "photo retouch"]);
    expect(telegramFocusedKeywordChannels(env)).toEqual(["second", "third"]);
    expect(telegramFocusedKeywordQueries(env)).toEqual(["#ретушер", "ретушь"]);
    expect(buildTelegramRequests(env)).toEqual([
      { channel: "first" },
      { channel: "second" },
      { channel: "third", query: "#ретушер" },
      { channel: "third", query: "photo retouch" },
      { channel: "second", query: "#ретушер" },
      { channel: "second", query: "ретушь" },
      { channel: "third", query: "ретушь" }
    ]);
  });

  it("extracts only retoucher sections from multi-role Telegram digests", () => {
    const segments = extractTelegramRetouchSegments(
      rawTelegramLead(`1. #Ретушер
Для обработки личных семейных фотосессий. Обычно 30-35 фотографий на одну съемку. Оперативная сдача, естественная аккуратная ретушь.
На почту примеры работ, сроки и прайс: arnelamm@gmail.com

2. #Дизайнер
Срочно ищу дизайнера. Пишите в ЛС.

3. #Контентменеджер
Создание витрины, выкладка товаров, описание, обработка фотографий, общение с покупателями.

4. #Монтажер
Монтаж видеоуроков, 30+ видео до 20 минут каждое.`)
    );

    expect(segments).toHaveLength(1);
    expect(segments[0]?.externalId).toBe("channel/1#retouch-1");
    expect(segments[0]?.title).toBe("1. #Ретушер");
    expect(segments[0]?.body).toContain("семейных фотосессий");
    expect(segments[0]?.body).not.toContain("#Дизайнер");
    expect(segments[0]?.body).not.toContain("#Контентменеджер");
    expect(segments[0]?.metadata?.originalExternalId).toBe("channel/1");
  });

  it("drops retoucher headings without useful request details", () => {
    const segments = extractTelegramRetouchSegments(
      rawTelegramLead(`Ретушер (№143868)

#ретушер
Нужен портретный ретушер. До 250 р за фото. Присылайте ссылки на портфолио и цену сразу.
https://vk.com/redge_roller

#дизайнер
Нужен дизайнер карточек.`)
    );

    expect(segments).toHaveLength(1);
    expect(segments[0]?.body).toContain("Нужен портретный ретушер");
    expect(segments[0]?.body).not.toContain("Ретушер (№143868)");
  });

  it("does not turn noisy photographer or vocal sections into retouch leads", () => {
    const segments = extractTelegramRetouchSegments(
      rawTelegramLead(`1. #Фотограф
Нужен фотограф на съемку торжества. На выходе фото в цветокоррекции и легкой ретуши.

2. #Вокал
В этно-фолк проект требуются вокалистки.

3. #Видеограф
Нужен видеограф на мероприятие.`)
    );

    expect(segments).toEqual([]);
  });

  it("drops whole Telegram photographer and vocal posts from keyword collection", () => {
    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`Нужен фотограф на съемку торжества
14.06 на 6 часов
Велком и репортажная съемка вечера, гостей~35-40 человек
На выходе хочется получить:
Все удачные исходники Jpeg
Фото в цветокоррекции и легкой ретуши.
Не менее 30 фото с более прорисованной ретушью.
#Видеограф`)
      )
    ).toBe(false);

    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`#вокал
В современный этно-фолк проект требуются вокалистки, концерты, гастроли, съемки, контракт.`)
      )
    ).toBe(false);
  });

  it("keeps direct Telegram retouch and photo color-correction requests", () => {
    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`#ищу #ретушер #дизайн

Ищу спеца, кто может сделать цветкор уже имеющихся кадров. По всем вопросам в лс
@banana_056`)
      )
    ).toBe(true);

    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`Всем привет
Нужен хороший ретушер.
Задача: есть фото интерьера затемненные, нужно вытянуть освещение и поправить перспективы.
Будет 1 тестовая фотка.
Писать сразу с прайсом и портфолио @Oniasha`)
      )
    ).toBe(true);
  });

  it("keeps direct Telegram cleanup, background, and restoration photo tasks", () => {
    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`Нужно убрать блики с 12 фото украшений
Фото уже сняты, нужна аккуратная чистка бликов и мелких пятен. Оплата по договоренности, пишите с портфолио @retouch_client`)
      )
    ).toBe(true);

    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`Восстановить фото
Есть старый семейный снимок, нужно отреставрировать фото, убрать царапины и подготовить файл к печати. Бюджет обсуждаем.`)
      )
    ).toBe(true);

    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`Обтравка фото для каталога
Нужно обтравить 40 фото товара, заменить фон на белый, сохранить JPG и PNG.`)
      )
    ).toBe(true);
  });

  it("drops Telegram roles that only mention managing retouchers", () => {
    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`Арт-директор в DodoBrands

Что нужно делать:
— развивать бренд-дизайн и визуальный язык;
— ставить ТЗ фотографам и ретушерам, контролировать съёмки и постпродакшн;
— лидировать дизайн-команду.`)
      )
    ).toBe(false);
  });

  it("drops loose AI-designer retoucher vacancies without concrete photo editing work", () => {
    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`AI-дизайнер / ретушер

Требования: опыт работы с AI-инструментами и ретушью, внимательность к качеству изображения.
Контакт для отклика: @zlitvyakova
#вакансия #AIдизайнер #ретушер #IT #дизайн`)
      )
    ).toBe(false);
  });

  it("drops AI-retoucher video and age-progression postings from keyword collection", () => {
    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`AI- ретушер и видеомейкер: Age-progression проект

Нужен специалист по AI-ретуши, замене одежды, age-progression и коротким видео.
Присылайте портфолио генеративных роликов и image-to-video работ.`)
      )
    ).toBe(false);
  });

  it("drops designer, SMM, and reels roles with incidental photo processing", () => {
    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`Ищем дизайнера 🔍

Создание продающего графического контента для маркетплейса и соцсетей.
Требования: создание обложек, инфографики, обработка фото, Photoshop, Canva.`)
      )
    ).toBe(false);

    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`Рилсмейкер | удалёнка

Ищем Reels Maker для ресторанного проекта.
Задачи: монтаж роликов, базовая цветокоррекция и работа со звуком.`)
      )
    ).toBe(false);
  });

  it("drops marketplace-card designers and AI body/face manipulation posts", () => {
    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`Всем привет 😌 Ищу дизайнера (карточки товаров + контент для соцсетей).
Нужен тот кто сможет подготовить привлекающий и продающий графический контент для маркетплейса и соцсетей.
🛠 #обработка_фото #фотошоп`)
      )
    ).toBe(false);

    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`ИЩУ РЕТУШЕРА
Ищу ретушера на фотопроект. Основная задача - работа с фотографиями моделей в белье:
— аккуратно убрать белье так, будто его не было
— реалистично дорисовать части тела, скрытые бельем`)
      )
    ).toBe(false);
  });

  it("drops video montage and photographer posts with incidental color/photo wording", () => {
    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`💬 Монтажер

Ищу себе в команду монтажера для длинных видео ютуб формата.
Задачи: монтаж по сценарию, цветокоррекция, субтитры, motion-графика.
Оплата за каждое видео. #ищу #монтажер`)
      )
    ).toBe(false);

    expect(
      isRelevantTelegramRetouchLead(
        rawTelegramLead(`Шукаємо фотографа для предметної зйомки товарів
💰 1500 UAH
🛠 #обработка_фото #фотосъемка

Шукаємо фотографа для предметної зйомки. Що потрібно: Предметна фотозйомка товарів. Фото на білому фоні.`)
      )
    ).toBe(false);
  });
});
