import { describe, expect, it } from "vitest";
import { scoreLead } from "./scoring.js";

describe("scoreLead", () => {
  it("scores direct Russian retouching requests highly", () => {
    const result = scoreLead({
      title: "Нужен ретушер",
      body: "Портретная ретушь кожи, 10 фото, срочно",
      budget: "8 000 ₽"
    });

    expect(result.language).toBe("ru");
    expect(result.score).toBeGreaterThanOrEqual(70);
    expect(result.tags).toContain("retouch");
    expect(result.tags).toContain("urgent");
  });

  it("scores English ecommerce photo tasks as relevant", () => {
    const result = scoreLead({
      title: "Product photo retouching for ecommerce catalog",
      body: "Need Photoshop cleanup and color matching",
      budget: "$180"
    });

    expect(result.language).toBe("en");
    expect(result.score).toBeGreaterThanOrEqual(60);
    expect(result.tags).toContain("ecommerce");
  });

  it("scores Polish Useme retoucher jobs as relevant", () => {
    const result = scoreLead({
      title: "Retuszer Zdjęć (Ekspert Photoshop)",
      body: "Profesjonalna edycja serii zdjęć, retusz portretów, twarzy i włosów w Adobe Photoshop.",
      budget: "Negotiable",
      deadline: "29 days left",
      languageHint: "en"
    });

    expect(result.score).toBeGreaterThanOrEqual(60);
    expect(result.tags).toContain("retouch");
    expect(result.tags).toContain("retoucher");
  });

  it("penalizes non-photo video work", () => {
    const result = scoreLead({
      title: "Video editing for reels",
      body: "Need video editing and subtitles"
    });

    expect(result.score).toBeLessThan(30);
  });

  it("keeps paid Photoshop cleanup requests above the autopost threshold", () => {
    const result = scoreLead({
      title: "Remove bracelets and necklace from picture - will pay $5",
      body: "Need a simple Photoshop cleanup",
      budget: "will pay $5",
      languageHint: "en"
    });

    expect(result.score).toBeGreaterThanOrEqual(45);
    expect(result.tags).toContain("cleanup");
    expect(result.tags).toContain("paid");
  });

  it("does not promote generic Photoshop design tasks as retouching work", () => {
    const result = scoreLead({
      title: "Cделать несколько картинок в фотошопе",
      body: "Cделать несколько картинок в фотошопе",
      budget: "5 000 ₽",
      languageHint: "ru"
    });

    expect(result.score).toBeLessThan(35);
    expect(result.tags).toContain("photoshop");
    expect(result.tags).toContain("photo-editing");
  });

  it("penalizes ad creative tasks even when Photoshop is mentioned", () => {
    const result = scoreLead({
      title: "Отрисовать 10 картинок для авито в 1 объявление",
      body: "Нужен дизайнер с опытом Авито. Надо отрисовать кликбейтные изображения в фотошопе.",
      budget: "500 ₽",
      languageHint: "ru"
    });

    expect(result.score).toBeLessThan(35);
  });

  it("penalizes AI creator postings with retoucher wording", () => {
    const result = scoreLead({
      title: "AI креатор/ретушер",
      body: "Будет создавать визуальный контент нового поколения с помощью нейросетей",
      budget: "з.п. не указана",
      languageHint: "ru"
    });

    expect(result.score).toBeLessThan(35);
  });

  it("penalizes AI-retoucher video and age-progression postings", () => {
    const result = scoreLead({
      title: "AI- ретушер и видеомейкер: Age-progression проект",
      body: "Нужен специалист по AI-ретуши, замене одежды, age progression и коротким видео.",
      budget: "по договоренности",
      languageHint: "ru"
    });

    expect(result.score).toBeLessThan(35);
  });

  it("keeps AI-assisted photo retouching and photo processing above the autopost threshold", () => {
    const result = scoreLead({
      title: "AI ретушь и обработка фото для каталога",
      body: "Нужен ретушер: обработать фото товара, убрать фон, сделать цветокоррекцию и аккуратно использовать нейросети.",
      budget: "8 000 ₽",
      languageHint: "ru"
    });

    expect(result.score).toBeGreaterThanOrEqual(35);
    expect(result.tags).toContain("retouch");
    expect(result.tags).toContain("photo-editing");
  });

  it("does not promote generic catalog assembly as photo retouching", () => {
    const result = scoreLead({
      title: "Нужен срочно дизайнер",
      body: "Работа заключается в досборке каталога в 4 странички, исходники и шаблоны имеются",
      languageHint: "ru"
    });

    expect(result.score).toBeLessThan(35);
  });

  it("keeps Russian photo retouching tasks above the autopost threshold", () => {
    const result = scoreLead({
      title: "Ретушь фотографии картины: удалить блики со стекла",
      body: "Необходимо удалить отражения и блики со стекла на фотографии картины",
      budget: "1 000 ₽",
      languageHint: "ru"
    });

    expect(result.score).toBeGreaterThanOrEqual(35);
    expect(result.tags).toContain("retouch");
    expect(result.tags).toContain("cleanup");
  });

  it("keeps Russian background, object removal, and restoration tasks above the autopost threshold", () => {
    const background = scoreLead({
      title: "Обтравка фото для каталога",
      body: "Нужно обтравить 40 фото товара и заменить фон на белый.",
      budget: "4 000 ₽",
      languageHint: "ru"
    });
    const restoration = scoreLead({
      title: "Реставрация фото",
      body: "Нужно отреставрировать старое фото, убрать царапины и пятна.",
      budget: "2 000 ₽",
      languageHint: "ru"
    });
    const cleanup = scoreLead({
      title: "Убрать предмет с фото",
      body: "Есть готовые фотографии интерьера, нужно удалить предметы в кадре и выровнять фон.",
      budget: "1 500 ₽",
      languageHint: "ru"
    });

    expect(background.score).toBeGreaterThanOrEqual(35);
    expect(background.tags).toContain("background-removal");
    expect(restoration.score).toBeGreaterThanOrEqual(35);
    expect(restoration.tags).toContain("restoration");
    expect(cleanup.score).toBeGreaterThanOrEqual(35);
    expect(cleanup.tags).toContain("cleanup");
  });

  it("keeps retoucher requests for existing photo sessions above the autopost threshold", () => {
    const result = scoreLead({
      title: "#Ретушер",
      body:
        "Для обработки личных семейных фотосессий. Обычно 30-35 фотографий на одну съемку. Оперативная сдача, естественная аккуратная ретушь.",
      languageHint: "ru"
    });

    expect(result.score).toBeGreaterThanOrEqual(35);
    expect(result.tags).toContain("retouch");
  });

  it("keeps paid social photo editing requests above the autopost threshold", () => {
    const result = scoreLead({
      title: "Нужно обработать фото",
      body: "Оплачу обработку фото для каталога, нужен аккуратный цвет и фон",
      languageHint: "ru"
    });

    expect(result.score).toBeGreaterThanOrEqual(35);
    expect(result.tags).toContain("paid");
    expect(result.tags).toContain("photo-editing");
  });

  it("keeps direct retoucher vacancies above the autopost threshold even with AI/3D requirements", () => {
    const result = scoreLead({
      title: "Главный ретушёр",
      body:
        "Опыт ретуши от 5 лет, Photoshop, Lightroom, предметная съемка, понимание CG / 3D-пайплайнов, навыки работы с нейросетями. Контакт для отклика.",
      languageHint: "ru"
    });

    expect(result.score).toBeGreaterThanOrEqual(35);
    expect(result.tags).toContain("retoucher");
  });

  it("keeps marketplace photo retouching tasks even when Amazon listing is mentioned", () => {
    const result = scoreLead({
      title: "Amazon product photo retouching",
      body: "Need retouching, background cleanup and color correction for product photos before listing.",
      budget: "$120",
      languageHint: "en"
    });

    expect(result.score).toBeGreaterThanOrEqual(35);
    expect(result.tags).toContain("retouch");
  });

  it("keeps high-volume photo batches with retouching and background cleanup above the autopost threshold", () => {
    const result = scoreLead({
      title: "High-Volume Photo Editing Required",
      body:
        "I have well over 50 images that need a consistent professional finish, from subtle retouching and colour balancing to full-scale background cleanup. Deliver high-resolution JPEG plus layered PSDs.",
      budget: "₹750-1250",
      languageHint: "en"
    });

    expect(result.score).toBeGreaterThanOrEqual(35);
    expect(result.tags).toContain("background-removal");
  });

  it("penalizes retoucher self-promotion posts", () => {
    const result = scoreLead({
      title: "Принимаю заказы на ретушь",
      body: "Я ретушер, сделаю ретушь портретов и обработку фото",
      languageHint: "ru"
    });

    expect(result.score).toBeLessThan(35);
  });

  it.each([
    {
      title: "Создание презентации",
      body: "Сделать презу под речь, желательно со смешными картинками. Бюджет от 2 000 ₽ до 6 000 ₽. #презентации_инфографика"
    },
    {
      title: "Фотосессия стоматологии на iPhone для контента карточки на Яндекс Картах",
      body: "Провести короткую фотосессию. 30-40 фотографий и 3-5 вертикальных видео для Reels / Shorts. Обработка: свет и контраст, без тяжелого ретуша."
    },
    {
      title: "Создать карточку товара (духи) для маркетплейса",
      body: "Оформить главное изображение карточки, подготовить инфографику и дополнительные слайды в едином стиле. Бюджет 1000 рублей."
    },
    {
      title: "Chandelier Listing on Amazon & Flipkart",
      body:
        "I need someone to create and optimize product listings for fancy chandeliers on Amazon and Flipkart. Create SEO-friendly product descriptions, use high-quality images, set competitive prices, ensure compliance with platform guidelines. Experience with product photography."
    },
    {
      title: "Realistic Logo & Vehicle Livery Replacement for Website Images",
      body:
        "Looking for an experienced photo editor, retoucher or graphic designer to replace old logos, text and vehicle branding. Experience with clothing/logo mockups, photo retouching and vehicle livery edits would be ideal."
    },
    {
      title: "YouTube Thumbnail and Photo Editing",
      body: "Need thumbnails for videos, text overlays, background removal and color correction."
    },
    {
      title: "3d модельки майнкрафт срочно",
      body: "Нужно создавать модельки в ванильном стиле майнкрафта, гекоклиб и текстуры к ним. Оплата 3000 ₽."
    },
    {
      title: "3D-фигурка человека по фото в STL для печати",
      body: "Ищу 3D-моделлера. Нужно подготовить персональную 3D-фигурку человека по фото для FDM 3D-печати и цельную STL-модель."
    },
    {
      title: "Запустить майл-рассылку",
      body: "Нужно подобрать сервис рассылки, перенести html письма и запустить отправку по базе. Бюджет 9000 ₽."
    },
    {
      title: "Отредактировать текст на изображениях",
      body: "Нужно заменить текст на готовых изображениях. Оплата 1000 ₽."
    },
    {
      title: "Поправить открытку в фотошоп",
      body: "Нужно поправить открытку в Photoshop, бюджет 3000 ₽."
    },
    {
      title: "Поиск дроп доменов RU SU COM ORG",
      body: "Срочно нужен поиск доменов, бюджет 5000 ₽."
    },
    {
      title: "Озвучка через ии небольшой кусочек",
      body: "Нужно сделать озвучку через ИИ. Бюджет 1000 ₽."
    },
    {
      title: "Создание коротких видео",
      body: "Нужно сделать короткие видео для соцсетей. Бюджет 3000 ₽."
    },
    {
      title: "Перенос постов яндекс пульс",
      body: "Нужно перенести посты, оплата 2000 ₽."
    },
    {
      title: "Арт покемона Джолтеона",
      body: "Нужно нарисовать арт покемона, бюджет 1000 ₽."
    },
    {
      title: "LowCost | Лоукост",
      body:
        "Нужен фотограф на съемку торжества. Велком и репортажная съемка вечера, гостей. На выходе хочется получить фото в цветокоррекции и легкой ретуши."
    },
    {
      title: "Вокал (№143857)",
      body:
        "#вокал В современный этно-фолк проект требуются вокалистки. Проект коммерческий, концерты, гастроли, съемки, контракт."
    },
    {
      title: "Reactivate Suspended Seller Account",
      body:
        "My Amazon seller account is currently suspended because of product authenticity complaints. I have removed the affected listings and need an evidence-backed Plan of Action."
    },
    {
      title: "Professional Portrait Photography",
      body:
        "I’m commissioning a set of high-quality portraits and need a photographer who can handle everything from lighting to light retouching. The shoot will focus on individual head-and-shoulder shots."
    },
    {
      title: "Classic Wedding Album Design ASAP",
      body:
        "I have a set of wedding photos ready and want them arranged into a timeless album. Need refined typography, balanced layout, press-ready PDF and a digital version."
    },
    {
      title: "Quick Product Photo Needed",
      body:
        "We’re looking for a simple straightforward photo of our product. No special skills or editing required, just take the photo and send it over."
    },
    {
      title: "Male Model and Photo Editor for Jeans Showcase",
      body:
        "We are looking for a male model to showcase wide-leg and cargo jeans fits effectively. The ideal candidate should also have photo editing skills."
    },
    {
      title: "Верстальщик-ретушер",
      body:
        "Обязанности: верстка полиграфической продукции без дополнительной ретуши, адаптация дизайна под нужное количество кадров, работа с готовыми макетами."
    }
  ])("keeps non-retouch marketplace noise below the autopost threshold: $title", ({ title, body }) => {
    const result = scoreLead({
      title,
      body,
      budget: "9 000 ₽",
      languageHint: "ru"
    });

    expect(result.score).toBeLessThan(35);
  });
});
