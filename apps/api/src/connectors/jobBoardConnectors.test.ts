import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { adzunaJobToLead } from "./adzunaConnector.js";
import { aquentHitToLead, parseAquentOptions } from "./aquentConnector.js";
import { arbeitnowJobToLead } from "./arbeitnowConnector.js";
import { avitoCardToLead, avitoDateToIso, parseAvitoCards, parseAvitoDetail } from "./avitoConnector.js";
import { behanceDetailToLead } from "./behanceConnector.js";
import { braveSearchConnector, braveSearchResultToLead } from "./braveSearchConnector.js";
import { builtInCardToLead } from "./builtInConnector.js";
import { careeristDateToIso, careeristJobToLead, parseCareeristJobs } from "./careeristConnector.js";
import { fetchConfiguredFeedUrl } from "./configuredFeedConnector.js";
import {
  careerjetJobToLead,
  careerjetRelativeDateToIso,
  parseCareerjetJobs
} from "./careerjetConnector.js";
import {
  coroflotDateToIso,
  coroflotJobToLead,
  parseCoroflotCards,
  parseCoroflotDetail
} from "./coroflotConnector.js";
import { designCrowdCardToLead, parseDesignCrowdCards } from "./designCrowdConnector.js";
import { dribbbleJobToLead, dribbbleRelativeDateToIso, parseDribbbleJobs } from "./dribbbleConnector.js";
import {
  entertainmentCareersJobToLead,
  parseEntertainmentCareersDetail,
  parseEntertainmentCareersSearch
} from "./entertainmentCareersConnector.js";
import {
  fashionUnitedJobToLead,
  parseFashionUnitedJobs,
  type FashionUnitedJob
} from "./fashionUnitedConnector.js";
import { fashionWorkieDetailToLead } from "./fashionWorkieConnector.js";
import { firecrawlSearchConnector, firecrawlSearchResultToLead } from "./firecrawlSearchConnector.js";
import { freelancerProjectToLead } from "./freelancerConnector.js";
import { parseGorodRabotJobs, parseGorodRabotRelativeDate, gorodRabotJobToLead } from "./gorodRabotConnector.js";
import { guruJobToLead, guruRelativeDateToIso, parseGuruJobs } from "./guruConnector.js";
import { extractHhSearchVacancies, hhSearchVacancyToLead } from "./hhConnector.js";
import {
  hubstaffTalentDateToIso,
  hubstaffTalentJobToLead,
  parseHubstaffTalentJobs
} from "./hubstaffTalentConnector.js";
import { himalayasJobToLead } from "./himalayasConnector.js";
import {
  ifYouCouldJobToLead,
  parseIfYouCouldDetail,
  parseIfYouCouldJobs
} from "./ifYouCouldConnector.js";
import { jobDataApiJobToLead } from "./jobDataApiConnector.js";
import { jobicyJobToLead } from "./jobicyConnector.js";
import { majorPlayersJobToLead, parseMajorPlayersJobs } from "./majorPlayersConnector.js";
import {
  mediabistroJobToLead,
  mediabistroRelativeDateToIso,
  parseMediabistroJobs
} from "./mediabistroConnector.js";
import { noDeskRssItemToLead } from "./noDeskConnector.js";
import { joobleJobToLead } from "./joobleConnector.js";
import {
  onlineJobsPhDateToIso,
  onlineJobsPhJobToLead,
  parseOnlineJobsPhJobs
} from "./onlineJobsPhConnector.js";
import { powerToFlyJobToLead } from "./powerToFlyConnector.js";
import { parseRabota1000Jobs, rabota1000DateToIso, rabota1000JobToLead } from "./rabota1000Connector.js";
import { parseRabotaJobPostings, rabotaJobToLead } from "./rabotaRuConnector.js";
import { reedJobToLead } from "./reedConnector.js";
import { parseRemoteRocketshipJobs, remoteRocketshipJobToLead } from "./remoteRocketshipConnector.js";
import { robertHalfInitialResults, robertHalfJobToLead } from "./robertHalfConnector.js";
import { simplyHiredJobToLead } from "./simplyHiredConnector.js";
import { parseSkipTheDriveJobs, skipTheDriveJobToLead } from "./skipTheDriveConnector.js";
import { superJobVacancyToLead } from "./superJobConnector.js";
import { parseTalentComJobs, talentComJobToLead } from "./talentComConnector.js";
import {
  parseTwentyFourSevenJobs,
  parseTwentyFourSevenPublishedAt,
  twentyFourSevenJobToLead
} from "./twentyFourSevenConnector.js";
import { trudvsemVacancyToLead } from "./trudvsemConnector.js";
import { parseUsemeJobs, usemeJobToLead } from "./usemeConnector.js";
import { weWorkRemotelyRssItemToLead } from "./weWorkRemotelyConnector.js";
import { workableJobToLead } from "./workableConnector.js";
import { zarplataSearchVacancyToLead } from "./zarplataConnector.js";
import { setProjectEnvFilesForTest } from "../config/projectEnv.js";

describe("job-board photo connectors", () => {
  const projectRoot = resolve(fileURLToPath(new URL("../../../..", import.meta.url)));

  it("reloads Brave and Firecrawl configuration from project env files without restarting connectors", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "retouch-search-env-"));
    const envFile = join(tempDir, "search.env");
    const restoreProjectEnvFiles = setProjectEnvFilesForTest([envFile]);
    const previousBraveKey = process.env.BRAVE_SEARCH_API_KEY;
    const previousFirecrawlKey = process.env.FIRECRAWL_API_KEY;

    try {
      delete process.env.BRAVE_SEARCH_API_KEY;
      delete process.env.FIRECRAWL_API_KEY;
      writeFileSync(envFile, "");

      expect(braveSearchConnector.configuration?.().status).toBe("waiting");
      expect(firecrawlSearchConnector.configuration?.().status).toBe("waiting");

      writeFileSync(envFile, "BRAVE_SEARCH_API_KEY=test-brave\nFIRECRAWL_API_KEY=test-firecrawl\n");

      expect(braveSearchConnector.configuration?.().status).toBe("ready");
      expect(firecrawlSearchConnector.configuration?.().status).toBe("ready");
    } finally {
      restoreProjectEnvFiles();
      if (previousBraveKey === undefined) {
        delete process.env.BRAVE_SEARCH_API_KEY;
      } else {
        process.env.BRAVE_SEARCH_API_KEY = previousBraveKey;
      }
      if (previousFirecrawlKey === undefined) {
        delete process.env.FIRECRAWL_API_KEY;
      } else {
        process.env.FIRECRAWL_API_KEY = previousFirecrawlKey;
      }
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("reads custom feed bridge payloads from project-local files", async () => {
    const tempDir = mkdtempSync(join(projectRoot, ".tmp-custom-feed-"));
    const feedPath = join(tempDir, "feed.json");

    try {
      writeFileSync(
        feedPath,
        JSON.stringify({
          items: [
            {
              id: "local-feed-1",
              title: "Photo retoucher needed for ecommerce catalog",
              body: "Need skin cleanup, color correction and background cleanup for product photos.",
              url: "https://example.com/jobs/local-feed-1",
              postedAt: "2026-06-14T10:00:00Z",
              budget: "$180"
            }
          ]
        })
      );

      const config = {
        source: {
          id: "custom-retouch-feeds",
          title: "Custom retouch feeds",
          kind: "watchlist" as const,
          languages: ["en" as const],
          enabled: true,
          method: "Configured RSS/Atom/JSON feed",
          notes: "Validation preset"
        },
        urlsEnv: "CUSTOM_RETOUCH_FEED_URLS",
        sourceName: "custom-retouch-feed",
        languageHint: "en" as const
      };
      const byFileUrl = await fetchConfiguredFeedUrl(pathToFileURL(feedPath).toString(), config, 0);
      const byRelativePath = await fetchConfiguredFeedUrl(relative(projectRoot, feedPath), config, 1);

      expect(byFileUrl.contentType).toBe("application/json");
      expect(byFileUrl.parsed).toHaveLength(1);
      expect(byFileUrl.relevant).toHaveLength(1);
      expect(byRelativePath.relevant[0]?.externalId).toBe("local-feed-1");
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("keeps Trudvsem vacancies with direct photo retouching duties", () => {
    const lead = trudvsemVacancyToLead({
      id: "trudvsem-1",
      "job-name": "Художник-конструктор (дизайнер)",
      duty: "Работа с клиентами по созданию макетов, ретушь, реставрация фотографий.",
      salary: "от 33000",
      "creation-date": "2026-06-10",
      vac_url: "https://trudvsem.ru/vacancy/card/example",
      company: { name: "ИП Пример" },
      region: { name: "Москва" }
    });

    expect(lead?.sourceId).toBe("trudvsem-retouch-jobs");
    expect(lead?.postedAt).toBe("2026-06-10T09:00:00.000Z");
    expect(lead?.budget).toBe("от 33000");
  });

  it("drops Trudvsem photojournalist vacancies with incidental retouching duties", () => {
    const lead = trudvsemVacancyToLead({
      id: "trudvsem-photojournalist",
      "job-name": "Фотокорреспондент",
      duty:
        "Фиксация изображения фотографической аппаратурой, выбор границ фотокадра, организация схемы освещения, простая цифровая ретушь и цветокоррекция материалов после съемки.",
      salary: "от 120243",
      "creation-date": "2026-06-23",
      vac_url: "https://trudvsem.ru/vacancy/card/photojournalist",
      company: { name: "Издательский дом" },
      region: { name: "Магаданская область" }
    });

    expect(lead).toBeUndefined();
  });

  it("parses Rabota.ru JobPosting JSON-LD with publication date", () => {
    const jobs = parseRabotaJobPostings(`
      <script type="application/ld+json">
        [{"@context":"https://schema.org","@type":"JobPosting","title":"Фотограф ретушер","url":"https://www.rabota.ru/vacancy/50360820/","datePosted":"2026-06-01T18:42:49.000Z","description":"Ретушь и обработка фото в Photoshop","estimatedSalary":{"currency":"RUB","value":{"minValue":65000,"maxValue":120000,"unitText":"MONTH"}}}]
      </script>
    `);
    const lead = rabotaJobToLead(jobs[0]);

    expect(jobs).toHaveLength(1);
    expect(lead?.sourceId).toBe("rabota-ru-retoucher-jobs");
    expect(lead?.externalId).toBe("50360820");
    expect(lead?.budget).toBe("65000-120000 RUB/month");
  });

  it("parses GorodRabot JSON-LD items and relative dates", () => {
    const jobs = parseGorodRabotJobs(`
      <script type="application/ld+json">
        {"@context":"http://schema.org","itemListElement":[{"position":1,"url":"https://gorodrabot.ru/advert/1058127204/retusher_moskva","name":"Ретушер","description":"Ретушь фотографий, цветокоррекция и обработка фото.","@type":"ListItem"}]}
      </script>
      <div class="vacancy snippet" data-config="{&quot;params&quot;:{&quot;id&quot;:1058127204}}">
        <a class="snippet__title-link link an-vc" href="https://gorodrabot.ru/advert/1058127204/retusher_moskva">Ретушер</a>
        <span class="snippet__salary">от 70 000 <span class="snippet__currency">₽</span></span>
        <li class="snippet__meta-item snippet__meta-item_company"><span class="snippet__meta-value">Студия</span></li>
        <div class="snippet__source">день назад <span>с&nbsp;<span class="snippet__source-title">hh.ru</span></span></div>
      </div>
    `);
    const date = parseGorodRabotRelativeDate("день назад", Date.UTC(2026, 5, 16, 9));
    const hoursDate = parseGorodRabotRelativeDate("16 часов назад", Date.UTC(2026, 5, 16, 9));
    const lead = gorodRabotJobToLead(jobs[0]);

    expect(jobs).toHaveLength(1);
    expect(jobs[0].dateLabel).toBe("день назад");
    expect(date).toEqual({ postedAt: "2026-06-15T09:00:00.000Z", known: true });
    expect(hoursDate).toEqual({ postedAt: "2026-06-15T17:00:00.000Z", known: true });
    expect(lead?.sourceId).toBe("gorodrabot-retoucher-jobs");
    expect(lead?.externalId).toBe("1058127204");
  });

  it("parses Careerist retoucher vacancy cards with dates", () => {
    const nowMs = Date.UTC(2026, 5, 18, 9);
    const jobs = parseCareeristJobs(
      `
      <div class="list send-res-from-catalog-container " id="87045346">
        <div class="list-header"><p class="line-36 card-text text-small ">05 Июня</p></div>
        <div class="list-block">
          <p class="h5 card-text">
            <a class="vak_hl vacancyLink" href="https://careerist.ru/vakansii/retusher-nyumaks-87045346.html" target="_blank"><em class="searchword">Ретушер</em>( Ньюмакс )</a>
          </p>
          <p class="card-text"><span class="text-muted room text-small">Москва</span></p>
          <p class="card-text"> от <strong>70 000</strong>&nbsp; руб. </p>
          <p class="card-text"> Компания &quot;Ньюмакс&quot; Потоковая ретушь, цветокоррекция и обработка фото для каталога.</p>
        </div>
      </div>
      `,
      nowMs
    );
    const date = careeristDateToIso("05 Июня", nowMs);
    const lead = careeristJobToLead(jobs[0], nowMs);

    expect(jobs).toHaveLength(1);
    expect(date).toEqual({ postedAt: "2026-06-05T09:00:00.000Z", known: true });
    expect(lead?.sourceId).toBe("careerist-retoucher-jobs");
    expect(lead?.externalId).toBe("87045346");
    expect(lead?.budget).toBe("от 70 000 руб.");
  });

  it("parses Rabota1000 retoucher vacancy cards and drops non-photo hybrids", () => {
    const nowMs = Date.UTC(2026, 5, 18, 9);
    const jobs = parseRabota1000Jobs(
      `
      <div class="vacancy-list__snippet vacancy relative">
        <a href="/vacancy/103882108" data-vacancy-id="103882108" data-direct="1">
          <h2>Ретушер ювелирных изделий</h2>
        </a>
        <p class="mb-4 font-medium text-gray-800 text-lg leading-tight">80 000 руб.</p>
        <div class="mb-4 font-medium text-base text-gray-500">
          <a>Костромской центр правовых и бухгалтерских услуг</a>
          <span class="block font-normal leading-tight">Кострома</span>
        </div>
        <span class="bg-blue-100 text-blue-800 text-xs font-semibold">25 мая 2026 г.</span>
        <p class="mb-3 text-[15px] md:text-base">Ретушь ювелирных изделий, цветокоррекция, обработка фото в Photoshop.</p>
      </div>
      <div class="vacancy-list__snippet vacancy relative">
        <a href="/vacancy/103882109" data-vacancy-id="103882109" data-direct="1">
          <h2>Гравировщик-ретушер</h2>
        </a>
        <span class="bg-blue-100 text-blue-800 text-xs font-semibold">25 мая 2026 г.</span>
        <p class="mb-3 text-[15px] md:text-base">Гравировка изделий, работа на станке.</p>
      </div>
      `,
      nowMs
    );
    const date = rabota1000DateToIso("25 мая 2026 г.", nowMs);
    const lead = rabota1000JobToLead(jobs[0], nowMs);

    expect(jobs).toHaveLength(2);
    expect(date).toEqual({ postedAt: "2026-05-25T09:00:00.000Z", known: true });
    expect(lead?.sourceId).toBe("rabota1000-retoucher-jobs");
    expect(lead?.externalId).toBe("103882108");
    expect(lead?.budget).toBe("80 000 руб.");
    expect(rabota1000JobToLead(jobs[1], nowMs)).toBeUndefined();
  });

  it("parses Avito retoucher vacancies with detail dates and drops monument noise", () => {
    const nowMs = new Date(2026, 5, 18, 12).getTime();
    const cards = parseAvitoCards(`
      <div data-marker="item" data-item-id="8132097929">
        <meta itemProp="description" content="Требуется ретушер/дизайнер для обработки детских фотографий. Ретушь, обработка фото, Photoshop."/>
        <a data-marker="item-title" href="/tyumen/vakansii/retusher_fotografiy_8132097929?context=abc">Ретушер фотографий</a>
        <span data-marker="item-price-value">от 70 000 ₽</span>
        <p data-marker="item-specific-params">Гибкий график · Опыт более 3 лет</p>
        <div data-marker="item-location">Тюмень</div>
      </div>
      <div data-marker="item" data-item-id="8000000000">
        <meta itemProp="description" content="Ритуальные услуги, ретушь портретов на памятники, гравировка гранита."/>
        <a data-marker="item-title" href="/moskva/vakansii/retusher_na_pamyatniki_8000000000">Ретушер на памятники</a>
      </div>
    `);
    const detail = parseAvitoDetail(
      `
        \\"googleJobPosting\\":{\\"@type\\":\\"JobPosting\\",\\"title\\":\\"Ретушер фотографий\\",\\"datePosted\\":\\"2026-06-17\\",\\"description\\":\\"Обработка детских фотографий, цветокоррекция и ретушь в Photoshop.\\",\\"hiringOrganization\\":{\\"name\\":\\"Школьная пора\\"},\\"baseSalary\\":{\\"currency\\":\\"RUB\\",\\"value\\":{\\"minValue\\":70000,\\"unitText\\":\\"MONTH\\"}}}
        <span data-marker="item-view/item-date"> · вчера в 14:53</span>
      `,
      nowMs
    );
    const relativeDate = avitoDateToIso(" · вчера в 14:53", nowMs);
    const lead = avitoCardToLead(cards[0], detail, nowMs);

    expect(cards).toHaveLength(2);
    expect(cards[0].url).toBe("https://www.avito.ru/tyumen/vakansii/retusher_fotografiy_8132097929");
    expect(relativeDate).toEqual({ postedAt: "2026-06-17T11:53:00.000Z", known: true });
    expect(detail.postedAt).toBe("2026-06-17T09:00:00.000Z");
    expect(lead?.sourceId).toBe("avito-retoucher-jobs");
    expect(lead?.externalId).toBe("8132097929");
    expect(lead?.author).toBe("Школьная пора");
    expect(lead?.budget).toBe("от 70 000 ₽");
    expect(avitoCardToLead(cards[1], detail, nowMs)).toBeUndefined();
  });

  it("parses HH-like SSR vacancies with publication dates", () => {
    const postedAt = new Date().toISOString();
    const vacancies = extractHhSearchVacancies(`
      <script>
        window.__INITIAL_STATE__={"vacancies":[{"vacancyId":133597876,"name":"Ретушер/графический дизайнер","company":{"visibleName":"Fashion Brand"},"compensation":{"from":80000,"to":120000,"currencyCode":"RUR"},"publicationTime":{"$":"${postedAt}"},"area":{"name":"Москва"},"links":{"desktop":"https://hh.ru/vacancy/133597876"},"snippet":{"requirement":"Ретушь и обработка фото в Photoshop.","responsibility":"Цветокоррекция каталожных изображений."}}],"other":[]};
      </script>
    `);
    const hhLead = hhSearchVacancyToLead(vacancies[0], {
      sourceId: "hh-vacancies",
      source: "hh",
      fallbackHost: "hh.ru"
    });
    const zarplataLead = zarplataSearchVacancyToLead({
      ...vacancies[0],
      links: { desktop: "https://zarplata.ru/vacancy/133597876" }
    });

    expect(vacancies).toHaveLength(1);
    expect(hhLead?.sourceId).toBe("hh-vacancies");
    expect(hhLead?.externalId).toBe("133597876");
    expect(hhLead?.budget).toBe("80000-120000 RUR");
    expect(zarplataLead?.sourceId).toBe("zarplata-retoucher-jobs");
    expect(zarplataLead?.url).toBe("https://zarplata.ru/vacancy/133597876");
  });

  it("drops broad HH-like content manager vacancies", () => {
    const lead = hhSearchVacancyToLead(
      {
        vacancyId: 9001,
        name: "Визуальный контент-менеджер для WB и Ozon",
        description: "Создание карточек, баннеров, инфографики и маркетингового контента для маркетплейсов.",
        publicationTime: { $: new Date().toISOString() },
        links: { desktop: "https://hh.ru/vacancy/9001" }
      },
      {
        sourceId: "hh-vacancies",
        source: "hh",
        fallbackHost: "hh.ru"
      }
    );

    expect(lead).toBeUndefined();
  });

  it("drops HH-like seller and AI-visualizer retoucher hybrids", () => {
    const options = {
      sourceId: "hh-vacancies",
      source: "hh",
      fallbackHost: "hh.ru"
    };

    expect(
      hhSearchVacancyToLead(
        {
          vacancyId: 9002,
          name: "Ретушер-продавец в детский парк",
          publicationTime: { $: new Date().toISOString() },
          links: { desktop: "https://hh.ru/vacancy/9002" }
        },
        options
      )
    ).toBeUndefined();
    expect(
      hhSearchVacancyToLead(
        {
          vacancyId: 9003,
          name: "Ретушер предметной фотографии и AI визуализатор",
          publicationTime: { $: new Date().toISOString() },
          links: { desktop: "https://hh.ru/vacancy/9003" }
        },
        options
      )
    ).toBeUndefined();
  });

  it("parses Careerjet relative dates", () => {
    const nowMs = Date.UTC(2026, 5, 13, 10, 0, 0);

    expect(careerjetRelativeDateToIso("today", nowMs)).toEqual({
      postedAt: "2026-06-13T10:00:00.000Z",
      known: true
    });
    expect(careerjetRelativeDateToIso("yesterday", nowMs)).toEqual({
      postedAt: "2026-06-12T10:00:00.000Z",
      known: true
    });
    expect(careerjetRelativeDateToIso("2 days ago", nowMs)).toEqual({
      postedAt: "2026-06-11T10:00:00.000Z",
      known: true
    });
  });

  it("keeps direct RemoteRocketship photo retoucher roles", () => {
    const lead = remoteRocketshipJobToLead({
      id: 12345,
      created_at: new Date().toISOString(),
      roleTitle: "Remote Photo Retoucher",
      companyName: "Studio Example",
      location: "Worldwide",
      locationType: "remote",
      employmentType: "contract",
      slug: "remote-photo-retoucher-worldwide",
      url: "https://example.com/jobs/photo-retoucher",
      jobDescriptionSummary: "Retouch ecommerce product photos, clean backgrounds and do color correction in Photoshop.",
      twoLineJobDescriptionSummary:
        "Remote photo retoucher for ecommerce product photos. Photoshop retouching, background cleanup and color correction."
    });

    expect(lead?.sourceId).toBe("remoterocketship-photo-jobs");
    expect(lead?.author).toBe("Studio Example");
    expect(lead?.url).toBe("https://example.com/jobs/photo-retoucher");
    expect(lead?.metadata?.remoteRocketshipUrl).toBe(
      "https://www.remoterocketship.com/remote-jobs/remote-photo-retoucher-worldwide"
    );
  });

  it("drops RemoteRocketship broad live noise roles", () => {
    expect(
      remoteRocketshipJobToLead({
        id: 1,
        created_at: new Date().toISOString(),
        roleTitle: "Product Marketing Manager",
        companyName: "Cira Apps Canada",
        jobDescriptionSummary: "Product Marketing Manager driving go-to-market execution"
      })
    ).toBeUndefined();
    expect(
      remoteRocketshipJobToLead({
        id: 2,
        created_at: new Date().toISOString(),
        roleTitle: "Product Photographer",
        companyName: "Photo Studio",
        jobDescriptionSummary: "Shoot product photos for ecommerce campaigns."
      })
    ).toBeUndefined();
  });

  it("parses RemoteRocketship Next.js jobs", () => {
    const jobs = parseRemoteRocketshipJobs(`
      <html>
        <script id="__NEXT_DATA__" type="application/json">
          {"props":{"pageProps":{"initialJobOpenings":[{"id":7,"roleTitle":"Photo Editor","created_at":"2026-06-14T10:00:00.000Z"}]}}}
        </script>
      </html>
    `);

    expect(jobs).toHaveLength(1);
    expect(jobs[0].roleTitle).toBe("Photo Editor");
  });

  it("keeps direct Major Players retoucher roles", () => {
    const lead = majorPlayersJobToLead({
      title: "Senior Photo Retoucher",
      dateLabel: "June 12, 2026",
      location: "London",
      contract: "Freelance",
      salary: "350 per day",
      body: "Retouch ecommerce product images in Photoshop, clean backgrounds and apply colour correction."
    });

    expect(lead?.sourceId).toBe("majorplayers-photo-jobs");
    expect(lead?.budget).toBe("350 per day");
    expect(lead?.postedAt).toBe("2026-06-12T00:00:00.000Z");
    expect(lead?.metadata?.contract).toBe("Freelance");
  });

  it("drops Major Players broad creative staffing noise", () => {
    expect(
      majorPlayersJobToLead({
        title: "Senior Account Manager",
        dateLabel: "June 12, 2026",
        contract: "Freelance",
        body: "Manage client services, creative teams and project budgets."
      })
    ).toBeUndefined();
    expect(
      majorPlayersJobToLead({
        title: "Photographer",
        dateLabel: "June 12, 2026",
        body: "Coordinate product photography and visual assets."
      })
    ).toBeUndefined();
  });

  it("parses Major Players Webflow job cards", () => {
    const jobs = parseMajorPlayersJobs(`
      <div fs-list-load="pagination" fs-list-element="list" role="list" class="c-collection_list cc-jobs w-dyn-items">
        <div role="listitem" class="c-collection_item cc-jobs w-dyn-item">
          <h2 class="c-text_xl">Photo Editor</h2>
          <div class="c-paragraph">June 12, 2026</div>
          <div fs-list-field="location" class="c-paragraph">Remote</div>
          <div class="c-paragraph cc-salary_to_currency">250</div><div class="c-paragraph">per day</div>
          <div fs-list-field="contract" class="c-paragraph">Freelance</div>
          <div wfu-decode="" class="c-paragraph cc-width_100 cc-job_description w-embed">
            &lt;p&gt;Edit ecommerce photos, retouch products and correct colour in Photoshop.&lt;/p&gt;
          </div>
        </div>
      </div>
    `);

    expect(jobs).toHaveLength(1);
    expect(jobs[0].title).toBe("Photo Editor");
    expect(jobs[0].location).toBe("Remote");
    expect(jobs[0].contract).toBe("Freelance");
  });

  it("keeps Workable remote photo editor roles with retouching signals", () => {
    const lead = workableJobToLead({
      id: "workable-photo-editor",
      title: "Photo Editor",
      state: "published",
      created: new Date().toISOString(),
      description:
        "<p>Remote photo editor needed for ecommerce images. Responsibilities include retouching, background removal, color correction and image resizing in Photoshop.</p>",
      url: "https://jobs.workable.com/view/photo-editor",
      language: "en",
      locations: ["TELECOMMUTE", "Philippines"],
      workplace: "remote",
      company: {
        title: "Remote VA",
        website: "https://example.com"
      },
      employmentType: "Full-time"
    });

    expect(lead?.sourceId).toBe("workable-photo-jobs");
    expect(lead?.author).toBe("Remote VA");
    expect(lead?.metadata?.location).toBe("Philippines");
  });

  it("drops Workable on-site and photographer/video noise", () => {
    expect(
      workableJobToLead({
        id: "onsite-retoucher",
        title: "Photo Retoucher",
        state: "published",
        created: new Date().toISOString(),
        description: "<p>Retouch fashion imagery.</p>",
        url: "https://jobs.workable.com/view/onsite-retoucher",
        locations: ["Paris, France"],
        workplace: "on_site"
      })
    ).toBeUndefined();
    expect(
      workableJobToLead({
        id: "photo-video",
        title: "FPV Drone Operator, Videographer & Photographer",
        state: "published",
        created: new Date().toISOString(),
        description: "<p>Capture photo and video content.</p>",
        url: "https://jobs.workable.com/view/photo-video",
        locations: ["TELECOMMUTE", "Germany"],
        workplace: "remote"
      })
    ).toBeUndefined();
  });

  it("keeps direct Careerjet photo retoucher roles", () => {
    const jobs = parseCareerjetJobs(`
      <article class="job clicky" data-url="/jobad/us123">
        <h2><a href="/jobad/us123" title="Senior Photo Retoucher">Senior Photo Retoucher</a></h2>
        <p class="company">Scattermesh</p>
        <ul class="location"><li>Herndon, VA</li></ul>
        <div class="desc">Work with photographers on ecommerce photo retouching and color correction.</div>
        <span class="badge badge-r badge-s badge-icon"><svg></svg> 2 days ago</span>
      </article>
    `);
    const lead = careerjetJobToLead(jobs[0], Date.UTC(2026, 5, 13, 10, 0, 0));

    expect(lead?.sourceId).toBe("careerjet-photo-retoucher-jobs");
    expect(lead?.author).toBe("Scattermesh");
    expect(lead?.postedAt).toBe("2026-06-11T10:00:00.000Z");
    expect(lead?.metadata?.relativeDate).toBe("2 days ago");
  });

  it("drops Careerjet photo booth and photographer roles", () => {
    expect(
      careerjetJobToLead({
        id: "cj-noise-1",
        title: "Photo Booth Technician",
        url: "https://www.careerjet.com/jobad/noise1",
        relativeDate: "today"
      })
    ).toBeUndefined();
    expect(
      careerjetJobToLead({
        id: "cj-noise-2",
        title: "Product Photographer",
        url: "https://www.careerjet.com/jobad/noise2",
        relativeDate: "today"
      })
    ).toBeUndefined();
  });

  it("keeps direct Jobicy photo retoucher roles", () => {
    const lead = jobicyJobToLead({
      id: 1,
      url: "https://jobicy.com/jobs/1-photo-retoucher",
      jobTitle: "Remote Photo Retoucher",
      companyName: "Studio",
      jobIndustry: ["Creative &amp; Design"],
      jobType: ["Contract"],
      jobGeo: "Worldwide",
      jobExcerpt: "Retouch ecommerce product photo sets in Lightroom and Photoshop.",
      jobDescription: "Need photo retouching, color correction, and product image cleanup.",
      pubDate: new Date().toISOString()
    });

    expect(lead?.sourceId).toBe("jobicy-photo-jobs");
    expect(lead?.metadata?.postedAtKnown).toBe(true);
  });

  it("parses SkipTheDrive jobs and keeps only direct photo retouch roles", () => {
    const jobs = parseSkipTheDriveJobs(`
      <article id="post-2001" class="post job type-job status-publish">
        <time datetime="${new Date().toISOString().slice(0, 10)}" class="post-date entry-date updated"></time>
        <h2 class="post-title entry-title"><a href="https://www.skipthedrive.com/job/studio-remote-photo-retoucher-2001/">Remote Photo Retoucher</a></h2>
        <span class='custom_fields_company_name_display_search_results'>&nbsp;Studio Co</span>
        <span class='custom_fields_job_date_display_search_results'><span></span>&nbsp;Today</span>
        <p><span class="excerpt_part">Retouch ecommerce product photos, color correction, background cleanup, Photoshop and Lightroom.</span></p>
      </article>
      <article id="post-2002" class="post job type-job status-publish">
        <time datetime="${new Date().toISOString().slice(0, 10)}" class="post-date entry-date updated"></time>
        <h2 class="post-title entry-title"><a href="https://www.skipthedrive.com/job/adobe-specialist-photoshop-2002/">Adobe Specialist (Photoshop)</a></h2>
        <span class='custom_fields_company_name_display_search_results'>&nbsp;micro1</span>
        <span class='custom_fields_job_date_display_search_results'><span></span>&nbsp;Today</span>
        <p><span class="excerpt_part">Adobe Photoshop AI trainer role, create training examples and evaluate prompts.</span></p>
      </article>
    `);

    expect(jobs).toHaveLength(2);

    const lead = skipTheDriveJobToLead(jobs[0]);
    expect(lead?.sourceId).toBe("skipthedrive-photo-jobs");
    expect(lead?.author).toBe("Studio Co");
    expect(lead?.metadata?.postedAtKnown).toBe(true);

    expect(skipTheDriveJobToLead(jobs[1])).toBeUndefined();
  });

  it("drops generic Jobicy motion/graphic design roles", () => {
    const lead = jobicyJobToLead({
      id: 2,
      url: "https://jobicy.com/jobs/2-motion-designer",
      jobTitle: "Motion Designer",
      jobIndustry: ["Creative &amp; Design"],
      jobDescription: "Create animation assets in After Effects and Photoshop.",
      pubDate: new Date().toISOString()
    });

    expect(lead).toBeUndefined();
  });

  it("keeps direct Himalayas photo roles and drops video/graphic/multimedia noise", () => {
    const directLead = himalayasJobToLead({
      title: "Photo Editor",
      companyName: "Studio",
      excerpt: "Handle photo retouching, Lightroom, Photoshop, color correction, and background removal.",
      description: "Remote ecommerce photo editing role.",
      pubDate: Math.floor(Date.now() / 1000),
      applicationLink: "https://himalayas.app/jobs/photo-editor",
      guid: "himalayas-direct-photo-editor"
    });

    expect(directLead?.sourceId).toBe("himalayas-photo-jobs");
    expect(directLead?.metadata?.postedAtKnown).toBe(true);

    for (const job of [
      {
        title: "Graphic Designer",
        excerpt: "Ecommerce graphic design with photo editing and creative direction.",
        description: "Create banners, ad graphics, and social assets in Photoshop."
      },
      {
        title: "Video and Photo Editor for Canadian Construction Company",
        excerpt: "Edit video and photo content for social channels.",
        description: "Video editing, reels, motion graphics, and photo cleanup."
      },
      {
        title: "Multimedia Production Associate",
        excerpt: "Support multimedia production workflows.",
        description: "Work on photo editing, content, and multimedia production."
      },
      {
        title: "Automotive Retoucher - Talent pool",
        excerpt: "This listing is not for an immediate open position.",
        description: "Join our talent pool for future retoucher openings."
      },
      {
        title: "Image Library Editor (Volunteer)",
        excerpt: "This is a remote, part-time volunteer position.",
        description: "Source, process, organize images and add metadata for editorial use."
      }
    ]) {
      expect(
        himalayasJobToLead({
          ...job,
          companyName: "Studio",
          pubDate: Math.floor(Date.now() / 1000),
          applicationLink: `https://himalayas.app/jobs/${job.title.toLowerCase().replaceAll(" ", "-")}`,
          guid: job.title
        })
      ).toBeUndefined();
    }
  });

  it("keeps Built In direct photo retoucher roles and drops mixed video roles", () => {
    expect(
      builtInCardToLead({
        id: "9667024",
        title: "Contract Commercial Video & Photo Editor",
        url: "https://builtin.com/job/contract-commercial-video-photo-editor/9667024",
        company: "CatFace",
        body:
          "Edit live-action ads, perform audio post, create motion graphics and light VFX, retouch ecommerce and lifestyle photos.",
        location: "Austin, TX, USA",
        workplace: "In-Office or Remote",
        postedAt: "2026-06-09T16:45:04.000Z",
        postedAtKnown: true
      })
    ).toBeUndefined();

    const lead = builtInCardToLead({
      id: "direct-retoucher",
      title: "Remote Photo Retoucher",
      url: "https://builtin.com/job/remote-photo-retoucher/direct-retoucher",
      company: "Studio",
      body: "Retouch ecommerce product photos, color correction, Photoshop, Lightroom and background cleanup.",
      location: "Remote",
      workplace: "Fully Remote",
      postedAt: "2026-06-09T16:45:04.000Z",
      postedAtKnown: true
    });

    expect(lead?.sourceId).toBe("builtin-photo-jobs");
    expect(lead?.author).toBe("Studio");
    expect(lead?.metadata?.postedAtKnown).toBe(true);
  });

  it("keeps direct PowerToFly photo retoucher roles and drops current broad search noise", () => {
    expect(
      powerToFlyJobToLead({
        id: 2537756,
        title: "Art Director",
        display_company_name: "Zillow",
        location: "Remote",
        published_on: new Date().toISOString(),
        description: "Lead in-house creative campaigns, photo and video shoots, brand systems, and art direction."
      })
    ).toBeUndefined();
    expect(
      powerToFlyJobToLead({
        id: 2549699,
        title: "Photographer, Zillow Media Experts (Portland, OR)",
        display_company_name: "Zillow",
        location: "Remote",
        published_on: new Date().toISOString(),
        description: "Shoot real estate media, floor plans, and photo packages for listing customers."
      })
    ).toBeUndefined();
    expect(
      powerToFlyJobToLead({
        id: 1,
        title: "Accounting Specialist Editor",
        display_company_name: "Studio",
        location: "Remote",
        published_on: new Date().toISOString(),
        description: "Edit accounting guidance and legal content for business readers."
      })
    ).toBeUndefined();
    expect(
      powerToFlyJobToLead({
        id: 2,
        title: "Motion Design & Video Editor",
        display_company_name: "Studio",
        location: "Remote",
        published_on: new Date().toISOString(),
        description: "Create video ads, motion graphics, animation, and After Effects templates."
      })
    ).toBeUndefined();

    const lead = powerToFlyJobToLead({
      id: "direct-retoucher",
      title: "Remote Photo Retoucher",
      display_company_name: "Studio",
      location: "Remote",
      employment_type: "Contract",
      published_on: new Date().toISOString(),
      description:
        "Retouch ecommerce product photos, color correction, background removal, Photoshop, Lightroom and post-production QA.",
      custom_apply_url: "https://example.com/apply"
    });

    expect(lead?.sourceId).toBe("powertofly-photo-jobs");
    expect(lead?.author).toBe("Studio");
    expect(lead?.url).toBe("https://example.com/apply");
    expect(lead?.metadata?.postedAtKnown).toBe(true);
  });

  it("keeps direct JobDataAPI remote photo retoucher roles", () => {
    const lead = jobDataApiJobToLead({
      id: 46208848,
      ext_id: "7766190003",
      company: { name: "Ruggable" },
      title: "Digital Imaging Specialist/Photo Retoucher - Contract",
      location: "Los Angeles, California, United States",
      types: [{ name: "Contract" }],
      has_remote: true,
      published: new Date().toISOString(),
      description:
        "Retouch ecommerce product photos, perform color correction, background cleanup, and post-production QA in Photoshop.",
      application_url: "https://job-boards.greenhouse.io/ruggable/jobs/7766190003"
    });

    expect(lead?.sourceId).toBe("jobdataapi-photo-jobs");
    expect(lead?.author).toBe("Ruggable");
    expect(lead?.metadata?.postedAtKnown).toBe(true);
    expect(lead?.metadata?.hasRemote).toBe(true);
  });

  it("drops JobDataAPI photographer and editorial photo desk noise", () => {
    expect(
      jobDataApiJobToLead({
        id: 1,
        title: "Photographer/Photo Editor (Seasonal)",
        has_remote: true,
        published: new Date().toISOString(),
        description: "Shoot team photography and select images for editorial galleries.",
        application_url: "https://example.com/noise"
      })
    ).toBeUndefined();
    expect(
      jobDataApiJobToLead({
        id: 2,
        title: "Managing Photo Editor",
        has_remote: true,
        published: new Date().toISOString(),
        description: "Lead a news photo desk, assign photographers, and write captions.",
        application_url: "https://example.com/news"
      })
    ).toBeUndefined();
  });

  it("keeps direct NoDesk remote photo retoucher RSS roles", () => {
    const lead = noDeskRssItemToLead({
      title: "Remote Photo Retoucher at Studio Co",
      link: "https://nodesk.co/remote-jobs/studio-photo-retoucher/",
      guid: "https://nodesk.co/remote-jobs/studio-photo-retoucher/",
      pubDate: "Thu, 11 Jun 2026 08:00:00 +0200",
      description:
        "Retouch ecommerce product photos in Photoshop and Lightroom, including color correction and background cleanup."
    });

    expect(lead?.sourceId).toBe("nodesk-photo-jobs");
    expect(lead?.title).toBe("Remote Photo Retoucher");
    expect(lead?.author).toBe("Studio Co");
    expect(lead?.postedAt).toBe("2026-06-11T06:00:00.000Z");
  });

  it("drops NoDesk broad design RSS noise", () => {
    expect(
      noDeskRssItemToLead({
        title: "Lead Product Designer at Mural",
        link: "https://nodesk.co/remote-jobs/mural-lead-product-designer/",
        pubDate: "Thu, 11 Jun 2026 08:00:00 +0200",
        description: "Design product workflows for AI collaboration."
      })
    ).toBeUndefined();
    expect(
      noDeskRssItemToLead({
        title: "Photographer/Photo Editor at League",
        link: "https://nodesk.co/remote-jobs/league-photographer-photo-editor/",
        pubDate: "Thu, 11 Jun 2026 08:00:00 +0200",
        description: "Shoot team photography and manage editorial galleries."
      })
    ).toBeUndefined();
  });

  it("keeps direct DesignCrowd photo retouch projects", () => {
    const cards = parseDesignCrowdCards(`
      <div class="project-card project-card--thin">
        <a href="https://www.designcrowd.com/jobs/job/4117000" data-test-job-header="4117000">Product photo retouching for ecommerce catalog</a>
        <p>Need clean background removal, color correction and Photoshop retouching for product photos.<br></p>
        <li class="tag">Photoshop Design Job</li>
        <ul class="project-card__list">
          <li><img alt="Budget" /> $240</li>
          <li><img alt="Time remaining" /> <span title="Deadline date 20-Jun-2026 2:35:23 AM UTC">5 days left</span></li>
        </ul>
      </div>
    `);
    const lead = designCrowdCardToLead(cards[0]);

    expect(lead?.sourceId).toBe("designcrowd-photoshop-jobs");
    expect(lead?.budget).toBe("$240");
    expect(lead?.metadata?.deadline).toBe("20-Jun-2026 2:35:23 AM UTC");
  });

  it("drops DesignCrowd logo and banner design noise", () => {
    const cards = parseDesignCrowdCards(`
      <div class="project-card project-card--thin">
        <a href="https://www.designcrowd.com/jobs/job/4117001" data-test-job-header="4117001">Logo design for an Optical named Allure Optical</a>
        <p>Create a logo and brand identity kit with banner ad versions.<br></p>
        <li class="tag">Graphic Design Job</li>
      </div>
    `);

    expect(designCrowdCardToLead(cards[0])).toBeUndefined();
  });

  it("keeps remote Reed photo retoucher roles", () => {
    const lead = reedJobToLead({
      jobDetail: {
        jobId: 57020001,
        jobTitle: "Remote Photo Retoucher",
        jobDescription:
          "Remote ecommerce photo retouching role. Retouch product photos, background cleanup, color correction, and Photoshop post-production.",
        displayDate: new Date().toISOString(),
        displayLocationName: "London",
        countyLocation: "London",
        ouName: "Studio Co",
        salaryCurrencyId: 1,
        salaryFrom: 30000,
        salaryTo: 36000,
        remoteWorkingOption: "Remote",
        taxonomyLevel1: "Creative",
        taxonomyLevel2: "Photo Retoucher"
      },
      profileName: "Studio Co",
      url: "/jobs/remote-photo-retoucher/57020001"
    });

    expect(lead?.sourceId).toBe("reed-photo-retouch-jobs");
    expect(lead?.author).toBe("Studio Co");
    expect(lead?.budget).toBe("GBP 30,000 - 36,000");
  });

  it("drops Reed optical, photographer, and on-site noise", () => {
    expect(
      reedJobToLead({
        jobDetail: {
          jobId: 1,
          jobTitle: "Optical Assistant",
          jobDescription: "Customer service in an optics store.",
          displayDate: new Date().toISOString(),
          remoteWorkingOption: "On-Site"
        },
        url: "/jobs/optical-assistant/1"
      })
    ).toBeUndefined();
    expect(
      reedJobToLead({
        jobDetail: {
          jobId: 2,
          jobTitle: "Property Photographer",
          jobDescription: "Shoot real estate photography and video tours.",
          displayDate: new Date().toISOString(),
          remoteWorkingOption: "Remote"
        },
        url: "/jobs/property-photographer/2"
      })
    ).toBeUndefined();
    expect(
      reedJobToLead({
        jobDetail: {
          jobId: 3,
          jobTitle: "Photo Retoucher",
          jobDescription: "Retouch ecommerce product photos in Photoshop.",
          displayDate: new Date().toISOString(),
          remoteWorkingOption: "On-Site"
        },
        url: "/jobs/photo-retoucher/3"
      })
    ).toBeUndefined();
  });

  it("keeps direct We Work Remotely photo retoucher RSS roles", () => {
    const lead = weWorkRemotelyRssItemToLead({
      title: "Studio Co: Remote Photo Retoucher",
      link: "https://weworkremotely.com/remote-jobs/studio-photo-retoucher",
      guid: "wwr-retoucher-1",
      pubDate: "Sat, 13 Jun 2026 12:00:00 +0000",
      description:
        "Retouch ecommerce product photos in Photoshop and Lightroom, color correction, background cleanup, and post-production QA."
    });

    expect(lead?.sourceId).toBe("weworkremotely-photo-jobs");
    expect(lead?.title).toBe("Remote Photo Retoucher");
    expect(lead?.author).toBe("Studio Co");
    expect(lead?.postedAt).toBe("2026-06-13T12:00:00.000Z");
  });

  it("drops We Work Remotely design and editorial noise", () => {
    expect(
      weWorkRemotelyRssItemToLead({
        title: "GM: Design Release Engineer - Semiconductor",
        link: "https://weworkremotely.com/remote-jobs/design-release-engineer",
        pubDate: "Sat, 13 Jun 2026 12:00:00 +0000",
        description: "Create and maintain design deliverables for semiconductor part numbers."
      })
    ).toBeUndefined();
    expect(
      weWorkRemotelyRssItemToLead({
        title: "Media Co: Picture Desk Editor",
        link: "https://weworkremotely.com/remote-jobs/picture-desk-editor",
        pubDate: "Sat, 13 Jun 2026 12:00:00 +0000",
        description: "Editorial news desk role selecting images and writing captions."
      })
    ).toBeUndefined();
  });

  it("keeps direct Fashion Workie retoucher roles with published dates", () => {
    const lead = fashionWorkieDetailToLead(
      "https://www.fashionworkie.com/job/junior-retoucher-22",
      `
        <link rel="canonical" href="https://www.fashionworkie.com/job/junior-retoucher-22" />
        <link rel="shortlink" href="https://www.fashionworkie.com/node/1698661" />
        <meta property="og:title" content="Junior Retoucher" />
        <meta property="article:published_time" content="2026-05-27T04:43:34+01:00" />
        <div class="views-field views-field-field-type"><span class="views-label views-label-field-type bold">Type of Position: </span><span class="field-content">Permanent Position</span></div>
        <div class="views-field views-field-field-company-name"><span class="views-label views-label-field-company-name bold">Company / Organisation / Artist Name: </span><span class="field-content">AYBL</span></div>
        <div class="views-field views-field-field-area-of-fashion"><span class="views-label views-label-field-area-of-fashion bold">Area of Fashion: </span><span class="field-content">Graphic Design &amp; Illustration</span></div>
        <span class="bold">Location:</span>&nbsp;<span class="field-content">Redditch</span>, <span class="field-content">UK</span>
        <div class="views-field views-field-field-hours"><span class="views-label views-label-field-hours bold">Hours: </span><span class="field-content">Full Time</span></div>
        <div class="views-field views-field-field-deadline-options"><span class="views-label views-label-field-deadline-options bold">Deadline: </span><span class="field-content">Ongoing</span></div>
        <div class="views-field views-field-field-expired-date"><span class="views-label views-label-field-expired-date bold">Ad Expires In: </span><span class="field-content">3 weeks</span></div>
        <div class="field field-name-body field-type-text-with-summary field-label-hidden">
          <div class="field-items">
            <div class="field-item even" property="content:encoded">
              <p>The main purpose of the Junior Retoucher</p>
              <p>Support retouching and enhancement of e-commerce imagery across AYBL Group.</p>
              <ul>
                <li>Retouch product images to brand standards, including colour correction, background clean-up, cropping, and image enhancements.</li>
                <li>Photoshop, Lightroom, and Capture One experience is a plus.</li>
              </ul>
            </div>
          </div>
        </div>
        <div class="clear"></div>
      `,
      Date.parse("2026-06-13T12:00:00.000Z")
    );

    expect(lead?.sourceId).toBe("fashionworkie-retouch-jobs");
    expect(lead?.externalId).toBe("1698661");
    expect(lead?.author).toBe("AYBL");
    expect(lead?.postedAt).toBe("2026-05-27T03:43:34.000Z");
    expect(lead?.metadata?.countryFocus).toBe("UK");
  });

  it("drops Fashion Workie photographer and graphic designer noise", () => {
    expect(
      fashionWorkieDetailToLead(
        "https://www.fashionworkie.com/job/photographer-graphic-designer",
        `
          <meta property="og:title" content="Photographer &amp; Graphic Designer - Leading Ladies Fashion Brand" />
          <meta property="article:published_time" content="2026-06-10T10:00:00+01:00" />
          <div class="field field-name-body field-type-text-with-summary field-label-hidden">
            <div class="field-items"><div class="field-item even" property="content:encoded">
              <p>Take campaign photos, design social media assets, and create marketing graphics.</p>
            </div></div>
          </div><div class="clear"></div>
        `,
        Date.parse("2026-06-13T12:00:00.000Z")
      )
    ).toBeUndefined();
    expect(
      fashionWorkieDetailToLead(
        "https://www.fashionworkie.com/job/junior-graphic-designer",
        `
          <meta property="og:title" content="Junior Graphic Designer" />
          <meta property="article:published_time" content="2026-06-10T10:00:00+01:00" />
          <div class="field field-name-body field-type-text-with-summary field-label-hidden">
            <div class="field-items"><div class="field-item even" property="content:encoded">
              <p>Create brand assets and retouch layout copy for lookbooks.</p>
            </div></div>
          </div><div class="clear"></div>
        `,
        Date.parse("2026-06-13T12:00:00.000Z")
      )
    ).toBeUndefined();
  });

  it("parses If You Could jobs and drops on-site retoucher roles", () => {
    const [job] = parseIfYouCouldJobs(`
      <article class="bg-white job-item col-12">
        <a class="link-reset hover-cinnamon block job-link" href="/jobs/2531447802">
          <h2 class="heading-2">Senior Retoucher</h2>
          <h3 class="subtitle-2">Eursa Major</h3>
          <dl>
            <dd>London [On-site]</dd>
            <dd>Senior</dd>
            <dd>Fixed Term</dd>
            <dd>Undisclosed</dd>
          </dl>
        </a>
      </article>
    `);
    const detail = parseIfYouCouldDetail(`
      <script type="application/ld+json">
        {"@context":"https://schema.org","@type":"JobPosting","datePosted":"2026-06-01T16:03:02.776000+00:00","validThrough":"2026-07-01T23:59:59.000000+00:00","description":"Need an experienced freelance retoucher with Photoshop, Capture One, colour grading and compositing. Position will be based at our London studio."}
      </script>
      <main>Job Description Need an experienced freelance retoucher. How to apply Send portfolio to office@example.com JOB # 2531447802</main>
    `);

    expect(job?.title).toBe("Senior Retoucher");
    expect(job?.company).toBe("Eursa Major");
    expect(detail.datePosted).toBe("2026-06-01T16:03:02.776Z");
    expect(detail.validThrough).toBe("2026-07-01T23:59:59.000Z");
    expect(ifYouCouldJobToLead(job, detail)).toBeUndefined();
  });

  it("keeps remote If You Could retoucher roles", () => {
    const lead = ifYouCouldJobToLead(
      {
        id: "remote-1",
        title: "Remote Photo Retoucher",
        company: "Studio",
        location: "Remote",
        level: "Midweight",
        contractType: "Freelance",
        salary: "£300 / day",
        url: "https://www.ifyoucouldjobs.com/jobs/remote-1"
      },
      {
        datePosted: new Date().toISOString(),
        validThrough: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        description: "Remote freelance photo retouching, Photoshop, Capture One, colour grading and compositing.",
        applyText: "Send portfolio by email."
      }
    );

    expect(lead?.sourceId).toBe("ifyoucould-retoucher-jobs");
    expect(lead?.metadata?.location).toBe("Remote");
  });

  it("keeps direct Arbeitnow photo editor roles", () => {
    const lead = arbeitnowJobToLead({
      slug: "photo-editor",
      url: "https://www.arbeitnow.com/jobs/photo-editor",
      company_name: "Studio",
      title: "Photo Editor",
      description: "Remote photo editing, retouching, background cleanup, and color correction.",
      remote: true,
      location: "Remote",
      tags: ["Photoshop", "Lightroom"],
      job_types: ["Contract"],
      created_at: Math.floor(Date.now() / 1000)
    });

    expect(lead?.sourceId).toBe("arbeitnow-photo-jobs");
    expect(lead?.metadata?.remote).toBe(true);
  });

  it("drops generic Arbeitnow graphic design roles", () => {
    const lead = arbeitnowJobToLead({
      slug: "graphic-designer",
      url: "https://www.arbeitnow.com/jobs/graphic-designer",
      title: "Graphic Designer",
      description: "Create print layouts, banners, typography, and social media creatives.",
      tags: ["Photoshop", "Illustrator"],
      created_at: Math.floor(Date.now() / 1000)
    });

    expect(lead).toBeUndefined();
  });

  it("parses Hubstaff Talent XHR job cards", () => {
    const html = `
      <div class="search-result">
        <a class="name" href="/jobs/photo-editor-54a3c4">Photo Editor</a>
        <a class="job-agency"><i></i>A1R Media</a>
        <span class="label">Hourly</span>
        <div class="pay-rate">$5/hr</div>
        <strong>HQ:</strong> United States<br>
        <span class="is-inline-block text-light-grey">
          <i class="fa" title="Created"></i>
          <span class="a-tooltip" data-original-title="June 12, 2026 at 8:10 pm">16 hrs ago</span>
        </span>
        <div class="profil-bio">
          Edit real estate photos in Lightroom and Photoshop with color correction, exposure adjustments,
          perspective corrections, window pulls, and sky replacements.
        </div>
        <a class="tag tag-sm">Photoshop</a>
        <a class="tag tag-sm">Photo Editing</a>
        <a class="tag tag-sm">Video Production &amp; Editing</a>
      </div>
    `;
    const payload = `$('#results').html("${html.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n")}");`;
    const jobs = parseHubstaffTalentJobs(payload, Date.UTC(2026, 5, 13, 10, 0, 0));

    expect(jobs).toHaveLength(1);
    expect(jobs[0].id).toBe("photo-editor-54a3c4");
    expect(jobs[0].title).toBe("Photo Editor");
    expect(jobs[0].company).toBe("A1R Media");
    expect(jobs[0].budget).toBe("$5/hr");
    expect(jobs[0].postedAt).toBe("2026-06-12T20:10:00.000Z");
    expect(jobs[0].tags).toContain("Photo Editing");
  });

  it("parses Hubstaff Talent relative and month dates", () => {
    const nowMs = Date.UTC(2026, 5, 13, 10, 0, 0);

    expect(hubstaffTalentDateToIso("16 hrs ago", undefined, nowMs)).toEqual({
      postedAt: "2026-06-12T18:00:00.000Z",
      known: true
    });
    expect(hubstaffTalentDateToIso("Apr 17", undefined, nowMs)).toEqual({
      postedAt: "2026-04-17T12:00:00.000Z",
      known: true
    });
  });

  it("keeps direct Hubstaff Talent photo editor roles", () => {
    const lead = hubstaffTalentJobToLead(
      {
        id: "photo-editor-54a3c4",
        title: "Photo Editor",
        url: "https://hubstafftalent.net/jobs/photo-editor-54a3c4",
        company: "A1R Media",
        location: "United States",
        budget: "$5/hr",
        jobType: "Hourly",
        body:
          "Edit real estate photos in Lightroom and Photoshop with color correction, exposure adjustments, perspective corrections, window pulls, and sky replacements.",
        tags: ["Photoshop", "Photo Editing", "Image Processing and Editing", "Video Production & Editing"],
        postedAt: new Date().toISOString(),
        postedAtKnown: true,
        postedAtLabel: "16 hrs ago"
      },
      "photo editor"
    );

    expect(lead?.sourceId).toBe("hubstafftalent-photo-jobs");
    expect(lead?.author).toBe("A1R Media");
    expect(lead?.metadata?.remote).toBe(true);
  });

  it("drops Hubstaff Talent motion and photo-video roles", () => {
    const lead = hubstaffTalentJobToLead({
      id: "motion-photo-video",
      title: "Motion Graphics Designer and Photo & Video Editor",
      url: "https://hubstafftalent.net/jobs/motion-photo-video",
      body: "Create video ads, motion graphics, social media content, and occasional photo editing.",
      tags: ["Photo Editing", "Video Production & Editing", "Motion Graphics"],
      postedAt: new Date().toISOString(),
      postedAtKnown: true
    });

    expect(lead).toBeUndefined();
  });

  it("drops Hubstaff Talent generic video editor roles", () => {
    const lead = hubstaffTalentJobToLead({
      id: "video-editor",
      title: "Video Editor",
      url: "https://hubstafftalent.net/jobs/video-editor",
      body: "Edit YouTube videos, reels, short-form video, and motion graphics in Premiere Pro.",
      tags: ["Photoshop", "Video Production & Editing"],
      postedAt: new Date().toISOString(),
      postedAtKnown: true
    });

    expect(lead).toBeUndefined();
  });

  it("parses Dribbble job cards and relative dates", () => {
    const jobs = parseDribbbleJobs(
      `
        <li class="job-list-item">
          <a class="job-link" rel="nofollow" href="/jobs/305000-Photo-Retoucher?source=index"></a>
          <span class="job-board-job-company">Studio</span>
          <h4 class="job-title job-board-job-title">Photo Retoucher</h4>
          <div class="job-details">Remote</div>
          <div class="posted-on hide-on-mobile">Posted about 18 hours ago</div>
        </li>
      `,
      Date.UTC(2026, 5, 13, 10, 0, 0)
    );

    expect(jobs).toHaveLength(1);
    expect(jobs[0].id).toBe("305000-Photo-Retoucher");
    expect(jobs[0].company).toBe("Studio");
    expect(jobs[0].location).toBe("Remote");
    expect(jobs[0].postedAt).toBe("2026-06-12T16:00:00.000Z");
  });

  it("parses Dribbble relative date variants", () => {
    const nowMs = Date.UTC(2026, 5, 13, 10, 0, 0);

    expect(dribbbleRelativeDateToIso("Posted 1 day ago", nowMs)).toEqual({
      postedAt: "2026-06-12T10:00:00.000Z",
      known: true
    });
    expect(dribbbleRelativeDateToIso("Posted 2 weeks ago", nowMs)).toEqual({
      postedAt: "2026-05-30T10:00:00.000Z",
      known: true
    });
  });

  it("keeps direct Dribbble photo retoucher roles", () => {
    const lead = dribbbleJobToLead({
      id: "305000-Photo-Retoucher",
      title: "Photo Retoucher",
      company: "Studio",
      url: "https://dribbble.com/jobs/305000-Photo-Retoucher",
      location: "Remote",
      relativeDate: "Posted about 18 hours ago",
      postedAt: new Date().toISOString(),
      postedAtKnown: true
    });

    expect(lead?.sourceId).toBe("dribbble-photo-jobs");
    expect(lead?.author).toBe("Studio");
    expect(lead?.metadata?.remote).toBe(true);
  });

  it("drops Dribbble generic Photoshop graphic design jobs", () => {
    const lead = dribbbleJobToLead({
      id: "304961-Graphic-Artist",
      title: "Graphic Artist",
      company: "BespokeBeautyBrands",
      url: "https://dribbble.com/jobs/304961-Graphic-Artist",
      location: "Remote",
      relativeDate: "Posted about 18 hours ago",
      postedAt: new Date().toISOString(),
      postedAtKnown: true
    }, "photoshop");

    expect(lead).toBeUndefined();
  });

  it("parses FashionUnited Apollo jobs only for the requested keyword connection", () => {
    const state = {
      ROOT_QUERY: {
        'jobsConnection({"first":25,"keywords":"retoucher","locales":["en-US"]})': {
          edges: [{ node: { __ref: "Job:1936567" } }]
        },
        'jobsConnection({"first":25,"locales":["en-US"]})': {
          edges: [{ node: { __ref: "Job:noise" } }]
        }
      },
      "Job:1936567": {
        id: 1936567,
        slug: "photography-retoucher-anaheim",
        title: "Photography Retoucher",
        teaser: "Retouch ecommerce photography in Photoshop.",
        publishedAt: "2026-05-07T06:41:10.173839Z"
      },
      "Job:noise": {
        id: 1958017,
        slug: "area-visual-manager",
        title: "Area Visual Manager",
        publishedAt: "2026-06-12T17:27:00.796922Z"
      }
    };
    const html = `<script>window.__APOLLO_STATE__=${JSON.stringify(state)};</script>`;

    expect(parseFashionUnitedJobs(html, "retoucher").map((job) => job.id)).toEqual([1936567]);
    expect(parseFashionUnitedJobs(html, "photo retoucher")).toEqual([]);
  });

  it("keeps FashionUnited direct photography retoucher roles", () => {
    const lead = fashionUnitedJobToLead(
      {
        id: 1936567,
        slug: "photography-retoucher-anaheim",
        title: "Photography Retoucher",
        teaser: "Retouch ecommerce product photography, color correction, and image cleanup in Photoshop.",
        city: "Anaheim",
        addressRegion: "California",
        postalCode: "92806",
        company: { displayName: "Pacsun" },
        publishedAt: "2026-05-07T06:41:10.173839Z"
      },
      "retoucher",
      { baseUrl: "https://fashionunited.com", locale: "en-US", market: "us" },
      Date.UTC(2026, 5, 13, 10, 0, 0)
    );

    expect(lead?.sourceId).toBe("fashionunited-photo-jobs");
    expect(lead?.author).toBe("Pacsun");
    expect(lead?.postedAt).toBe("2026-05-07T06:41:10.173Z");
    expect(lead?.metadata?.requiresWorkAuthorizationCheck).toBe(true);
  });

  it("keeps FashionUnited broad retoucher roles only when the body signals photo work", () => {
    const lead = fashionUnitedJobToLead(
      {
        id: 1943246,
        slug: "retoucher-peterborough",
        title: "Retoucher",
        teaser:
          "This role requires Photoshop and working closely with photographers and the content team on fashion ecommerce imagery.",
        city: "Peterborough",
        addressRegion: "England",
        company: { displayName: "Yours" },
        publishedAt: "2026-05-18T13:28:00.286958Z"
      },
      "retoucher",
      { baseUrl: "https://fashionunited.uk", locale: "en-GB", market: "uk" },
      Date.UTC(2026, 5, 13, 10, 0, 0)
    );

    expect(lead?.sourceId).toBe("fashionunited-photo-jobs");
    expect(lead?.metadata?.market).toBe("uk");
  });

  it("drops FashionUnited tailoring and generic design roles", () => {
    const tailoringJob: FashionUnitedJob = {
      id: 1,
      slug: "retoucheur-atelier-femme",
      title: "Retoucheur - Atelier Femme",
      teaser: "Tailoring, garment fitting, and alterations in the atelier.",
      publishedAt: new Date().toISOString()
    };
    const graphicJob: FashionUnitedJob = {
      id: 2,
      slug: "graphic-designer",
      title: "Graphic Designer",
      teaser: "Create social media assets in Photoshop and Illustrator.",
      publishedAt: new Date().toISOString()
    };

    expect(fashionUnitedJobToLead(tailoringJob)).toBeUndefined();
    expect(fashionUnitedJobToLead(graphicJob)).toBeUndefined();
  });

  it("parses Coroflot month labels and new labels", () => {
    const nowMs = Date.UTC(2026, 5, 13, 10, 0, 0);

    expect(coroflotDateToIso("Apr 10", nowMs)).toEqual({
      postedAt: "2026-04-10T12:00:00.000Z",
      known: true
    });
    expect(coroflotDateToIso("New", nowMs)).toEqual({
      postedAt: "2026-06-13T10:00:00.000Z",
      known: true
    });
  });

  it("parses Coroflot cards and keeps direct retoucher roles from detail pages", () => {
    const cards = parseCoroflotCards(`
      <li data-c-asset-id="674123">
        <a href="/design-jobs/Retoucher-APPARATUS-New-York-NY-674123" data-job-id="674123">
          <em>Apr 10</em>
          <div class="company_name">APPARATUS</div>
          <div class="job_title">Retoucher</div>
          <span class="loc">New York, NY</span>
        </a>
      </li>
    `);

    expect(cards).toHaveLength(1);
    expect(cards[0].id).toBe("674123");
    expect(cards[0].title).toBe("Retoucher");
    expect(cards[0].company).toBe("APPARATUS");

    const job = parseCoroflotDetail(
      cards[0],
      `
        <h1>Retoucher</h1>
        <h2 class="company_name">APPARATUS <a href="https://example.com">k</a></h2>
        <h2 class="location sp">New York, NY</h2>
        <span class="date_posted sp">Apr 10</span>
        <section id="job_description_public">
          <h5>Job Description</h5>
          <p>
            Own digital imaging, retouching and archiving for photographic works.
            Support post-production workflow, brand photography delivery, and color correction.
          </p>
        </section>
        <a href="/jobs/apply-via-web?job_id=674123&amp;url=https%3A%2F%2Fexample.com" id="apply_via_web_right">Apply Now</a>
      `
    );
    const lead = coroflotJobToLead(job, "retoucher", Date.UTC(2026, 5, 13, 10, 0, 0));

    expect(job.company).toBe("APPARATUS");
    expect(lead?.sourceId).toBe("coroflot-retoucher-jobs");
    expect(lead?.postedAt).toBe("2026-04-10T12:00:00.000Z");
    expect(lead?.author).toBe("APPARATUS");
    expect(lead?.metadata?.requiresWorkAuthorizationCheck).toBe(true);
  });

  it("drops Coroflot generic design and non-photo retoucher roles", () => {
    expect(
      coroflotJobToLead({
        id: "bad-designer",
        title: "Graphic Designer",
        description: "Create social assets in Photoshop and Illustrator.",
        url: "https://www.coroflot.com/design-jobs/bad",
        dateLabel: "New"
      })
    ).toBeUndefined();
    expect(
      coroflotJobToLead({
        id: "bad-atelier",
        title: "Retoucher",
        description: "Tailoring alterations, garment fitting, and sewing samples in the atelier.",
        url: "https://www.coroflot.com/design-jobs/bad2",
        dateLabel: "New"
      })
    ).toBeUndefined();
  });

  it("keeps direct Adzuna photo retoucher roles", () => {
    const lead = adzunaJobToLead(
      {
        id: "ad-1",
        title: "Photo Retoucher",
        description: "Retouch product photos, color correction, and Photoshop cleanup.",
        redirect_url: "https://api.adzuna.com/jobs/land/ad-1",
        created: new Date().toISOString(),
        company: { display_name: "Studio" },
        location: { display_name: "Remote" },
        category: { label: "Creative & Design" }
      },
      "gb"
    );

    expect(lead?.sourceId).toBe("adzuna-photo-jobs");
    expect(lead?.metadata?.country).toBe("gb");
  });

  it("drops generic Adzuna design roles", () => {
    const lead = adzunaJobToLead({
      id: "ad-2",
      title: "Graphic Designer",
      description: "Create layouts, banners, typography, and brand assets.",
      redirect_url: "https://api.adzuna.com/jobs/land/ad-2",
      created: new Date().toISOString()
    });

    expect(lead).toBeUndefined();
  });

  it("keeps direct Jooble photo editor roles", () => {
    const lead = joobleJobToLead(
      {
        id: "job-1",
        title: "Remote Photo Editor",
        snippet: "Photo editing, retouching, background cleanup, and color correction.",
        company: "Studio",
        location: "Remote",
        link: "https://jooble.org/job/photo-editor",
        updated: new Date().toISOString(),
        type: "Contract"
      },
      "photo editor",
      "Remote"
    );

    expect(lead?.sourceId).toBe("jooble-photo-jobs");
    expect(lead?.metadata?.query).toBe("photo editor");
  });

  it("drops generic Jooble graphic design roles", () => {
    const lead = joobleJobToLead(
      {
        id: "job-2",
        title: "Graphic Designer",
        snippet: "Create social media creatives, banners, and print layouts.",
        link: "https://jooble.org/job/graphic-designer",
        updated: new Date().toISOString()
      },
      "photo editor",
      "Remote"
    );

    expect(lead).toBeUndefined();
  });

  it("keeps direct SuperJob retoucher vacancies", () => {
    const lead = superJobVacancyToLead({
      id: 123,
      profession: "Фотограф-ретушер",
      candidat: "Ретушь и цветокоррекция предметных фото, обработка изображений в Photoshop.",
      link: "https://www.superjob.ru/vakansii/fotograf-retusher-123.html",
      firm_name: "Студия",
      town: { title: "Москва" },
      payment_from: 80000,
      payment_to: 120000,
      currency: "rub",
      date_published: Math.floor(Date.now() / 1000)
    });

    expect(lead?.sourceId).toBe("superjob-retoucher-jobs");
    expect(lead?.author).toBe("Студия");
    expect(lead?.budget).toBe("80000-120000 rub");
  });

  it("drops generic SuperJob design vacancies", () => {
    const lead = superJobVacancyToLead({
      id: 124,
      profession: "Графический дизайнер",
      candidat: "Разработка баннеров, макетов и брендированных материалов.",
      link: "https://www.superjob.ru/vakansii/graphic-designer-124.html",
      date_published: Math.floor(Date.now() / 1000)
    });

    expect(lead).toBeUndefined();
  });

  it("keeps relevant fresh Brave Search retouch results", () => {
    const lead = braveSearchResultToLead(
      {
        title: "Freelance photo retoucher needed for ecommerce product photos",
        url: "https://example.com/jobs/photo-retoucher",
        description:
          "Client is looking for paid product photo retouching, background cleanup, color correction, and ecommerce image editing.",
        age: "2 days ago",
        extra_snippets: ["Remote contract work for a skilled retoucher."]
      },
      "\"photo retoucher\" freelance job",
      1,
      Date.UTC(2026, 5, 14, 12, 0, 0)
    );

    expect(lead?.sourceId).toBe("brave-search-retouch-jobs");
    expect(lead?.postedAt).toBe("2026-06-12T12:00:00.000Z");
    expect(lead?.metadata?.postedAtKnown).toBe(true);
    expect(lead?.metadata?.query).toBe("\"photo retoucher\" freelance job");
  });

  it("keeps Brave Search direct wanted/photo-editor wording", () => {
    const lead = braveSearchResultToLead(
      {
        title: "Retoucher wanted for real estate photo editing",
        url: "https://example.com/jobs/real-estate-photo-editor",
        description:
          "Looking for a freelance photo editor to retouch interiors, color correct images, and clean up real estate photos.",
        page_age: "1 day ago"
      },
      "\"retoucher wanted\" \"photo\"",
      1,
      Date.UTC(2026, 5, 14, 12, 0, 0)
    );

    expect(lead?.sourceId).toBe("brave-search-retouch-jobs");
    expect(lead?.metadata?.query).toBe("\"retoucher wanted\" \"photo\"");
  });

  it("drops generic Brave Search design results", () => {
    const lead = braveSearchResultToLead(
      {
        title: "Graphic designer for logo and social media banners",
        url: "https://example.com/jobs/graphic-designer",
        description: "Create brand identity, logo files, banners, and presentation graphics.",
        age: "1 day ago"
      },
      "\"photo retoucher\" freelance job",
      2,
      Date.UTC(2026, 5, 14, 12, 0, 0)
    );

    expect(lead).toBeUndefined();
  });

  it("keeps Firecrawl results with known dates and direct retouch intent", () => {
    const lead = firecrawlSearchResultToLead(
      {
        title: "Photo retoucher needed for paid ecommerce images",
        url: "https://example.com/jobs/firecrawl-photo-retoucher",
        description:
          "Looking for a freelance photo retoucher for product photo retouching, background cleanup, and color correction.",
        date: "2026-06-13T09:30:00.000Z"
      },
      "\"photo retoucher\" freelance job",
      1,
      "news"
    );

    expect(lead?.sourceId).toBe("firecrawl-search-retouch-jobs");
    expect(lead?.postedAt).toBe("2026-06-13T09:30:00.000Z");
    expect(lead?.metadata?.postedAtKnown).toBe(true);
    expect(lead?.metadata?.resultType).toBe("news");
  });

  it("keeps Firecrawl direct real estate photo editor wording", () => {
    const lead = firecrawlSearchResultToLead(
      {
        title: "Remote real estate photo editor needed",
        url: "https://example.com/jobs/real-estate-editor",
        description:
          "Paid freelance work for a photo editor: retouch interiors, color correction, background cleanup, and Lightroom editing.",
        metadata: {
          publishedTime: "2026-06-13T09:30:00.000Z"
        }
      },
      "\"real estate photo editor\" \"remote\"",
      1,
      "web"
    );

    expect(lead?.sourceId).toBe("firecrawl-search-retouch-jobs");
    expect(lead?.metadata?.query).toBe("\"real estate photo editor\" \"remote\"");
  });

  it("drops Firecrawl web results without a known published date", () => {
    const lead = firecrawlSearchResultToLead(
      {
        title: "Photo retoucher needed for product photos",
        url: "https://example.com/jobs/no-date",
        description: "Paid product photo retouching and ecommerce color correction."
      },
      "\"photo retoucher\" freelance job",
      1,
      "web"
    );

    expect(lead).toBeUndefined();
  });

  it("keeps direct Behance photo retoucher roles with known posted dates", () => {
    const lead = behanceDetailToLead(
      "https://www.behance.net/joblist/fulltime/349233/Photo-Retoucher",
      `
        <meta name="title" content="Photo Retoucher">
        <meta name="description" content="Professional post-production services for fashion, beauty, jewelry, and ecommerce photography.">
        <a class="JobDetails-employerName-TmU">eVISUAL LLC</a>
        <div role="region" aria-label="Job Description">
          <div>
            We need high-volume catalog retouching, photo editing, color correction, and Photoshop cleanup.
          </div>
          <div class="JobDetails-additionalInfo-ESt">
        </div>
        <span class="JobDetails-additionalInfoLabel-fGK">Job Type</span><span class="JobDetails-additionalInfoText-KPR">Full-Time</span>
        <span class="JobDetails-additionalInfoLabel-fGK">Job Location</span><span class="JobDetails-additionalInfoText-KPR">Yerevan, Armenia</span>
        <span class="JobDetails-additionalInfoLabel-fGK">Date Posted</span><span class="JobDetails-additionalInfoText-KPR">May 24th, 2026</span>
        <span class="Badge-text-kub" aria-label="Fashion Retouching">Fashion Retouching</span>
        <span class="Badge-text-kub" aria-label="Retouching">Retouching</span>
      `
    );

    expect(lead?.sourceId).toBe("behance-photo-jobs");
    expect(lead?.externalId).toBe("349233");
    expect(lead?.postedAt).toBe("2026-05-24T12:00:00.000Z");
    expect(lead?.metadata?.postedAtKnown).toBe(true);
  });

  it("keeps Behance roles from the current embedded JSON payload", () => {
    const lead = behanceDetailToLead(
      "https://www.behance.net/joblist/fulltime/349233/Photo-Retoucher",
      `
        <script>
          window.__INITIAL_STATE__ = {
            "jobDetails": {
              "job": {
                "title": "Photo Retoucher",
                "description": "<p>Professional post-production services for fashion and beauty studios. We need catalog retouching, photo editing, color correction, Photoshop cleanup, and high-volume image retouching.</p>",
                "postedOn": 1779615364,
                "jobType": "FULLTIME",
                "locationDisplay": "Anywhere",
                "company": { "name": "eVISUAL LLC" },
                "creativeFields": [
                  { "name": "Fashion Retouching", "id": "183" },
                  { "name": "Retouching", "id": "136" }
                ]
              }
            }
          };
        </script>
      `
    );

    expect(lead?.sourceId).toBe("behance-photo-jobs");
    expect(lead?.externalId).toBe("349233");
    expect(lead?.postedAt).toBe("2026-05-24T09:36:04.000Z");
    expect(lead?.author).toBe("eVISUAL LLC");
    expect(lead?.metadata?.location).toBe("Anywhere");
    expect(lead?.metadata?.jobType).toBe("FULLTIME");
  });

  it("drops generic Behance design roles", () => {
    const lead = behanceDetailToLead(
      "https://www.behance.net/joblist/fulltime/1-Graphic-Designer",
      `
        <meta name="title" content="Graphic Designer">
        <meta name="description" content="Create brand systems, social media layouts, typography, and print design.">
        <span class="JobDetails-additionalInfoLabel-fGK">Date Posted</span><span class="JobDetails-additionalInfoText-KPR">June 1st, 2026</span>
      `
    );

    expect(lead).toBeUndefined();
  });

  it("keeps direct SimplyHired remote photo editor roles", () => {
    const lead = simplyHiredJobToLead(
      {
        jobKey: "sh-1",
        title: "Remote Wedding Photo Editor / Lightroom Editor",
        snippet: "Edit RAW wedding and event photo galleries with Lightroom and light retouching.",
        company: "Studio",
        location: "Remote",
        salaryInfo: "$18 - $25 an hour",
        botUrl: "/job/sh-1",
        dateOnIndeed: Date.now(),
        jobTypes: ["Contract"],
        remoteAttributes: ["Remote"],
        uncategorized: ["Adobe Lightroom", "Color correction", "Photo editing"]
      },
      "photo editor"
    );

    expect(lead?.sourceId).toBe("simplyhired-photo-jobs");
    expect(lead?.budget).toBe("$18 - $25 an hour");
    expect(lead?.metadata?.remote).toBe("Remote");
  });

  it("keeps SimplyHired photo editor roles with noisy platform tags", () => {
    const lead = simplyHiredJobToLead(
      {
        jobKey: "sh-1b",
        title: "Remote Wedding Photo Editor / Lightroom Editor",
        snippet: "The main responsibility is editing RAW wedding and event photos in Adobe Lightroom Classic.",
        botUrl: "/job/sh-1b",
        dateOnIndeed: Date.now(),
        jobTypes: ["Contract"],
        remoteAttributes: ["Remote"],
        uncategorized: ["Adobe Lightroom", "Adobe Premiere Pro", "Final Cut Pro", "Adobe After Effects", "Photo editing"]
      },
      "photo editor"
    );

    expect(lead?.sourceId).toBe("simplyhired-photo-jobs");
  });

  it("drops SimplyHired video and generic design roles", () => {
    const lead = simplyHiredJobToLead(
      {
        jobKey: "sh-2",
        title: "Video Editor",
        snippet: "Edit short-form videos, motion graphics, and social media clips.",
        botUrl: "/job/sh-2",
        dateOnIndeed: Date.now(),
        uncategorized: ["Motion graphics", "Social media"]
      },
      "photo editor"
    );

    expect(lead).toBeUndefined();
  });

  it("drops SimplyHired mixed photo/video editor roles", () => {
    const lead = simplyHiredJobToLead(
      {
        jobKey: "sh-3",
        title: "Contract Commercial Video & Photo Editor",
        snippet: "Create polished edits for YouTube, streaming platforms, and social media.",
        botUrl: "/job/sh-3",
        dateOnIndeed: Date.now(),
        uncategorized: ["Adobe Premiere Pro", "After Effects", "Motion graphics", "Photo manipulation"]
      },
      "photo editor"
    );

    expect(lead).toBeUndefined();
  });

  it("parses Talent.com escaped flight jobs", () => {
    const jobs = parseTalentComJobs(`
      <script>
        self.__next_f.push([1,"7:[[\\"$\\",\\"$L2d\\",null,{\\"jobs\\":[{\\"id\\":\\"tc-1\\",\\"source_title\\":\\"Senior Retoucher\\",\\"source_link\\":\\"https://example.com/job\\",\\"source_location\\":\\"Remote\\",\\"source_jobdesc_text\\":\\"Retouch ecommerce product photos and color correction.\\",\\"enrich_company_name\\":\\"Studio\\",\\"system_date_found\\":\\"2026-06-12T10:00:00Z\\"}]}]]"]);
      </script>
    `);

    expect(jobs).toHaveLength(1);
    expect(jobs[0].source_title).toBe("Senior Retoucher");
  });

  it("keeps direct Talent.com retoucher roles with known recent dates", () => {
    const lead = talentComJobToLead(
      {
        id: "tc-2",
        source_title: "Sr. Digital Retoucher - Williams Sonoma Home",
        source_link: "https://example.com/job",
        source_location: "Richmond, CA, United States",
        source_jobdesc_text: "Retouch product imagery, post-production, Photoshop cleanup, and color correction.",
        enrich_company_name: "Pottery Barn",
        enrich_geo_remote: "yes",
        enrich_jobtype: ["fulltime"],
        system_date_found: "2026-05-27T04:59:10Z"
      },
      "digital retoucher",
      Date.UTC(2026, 5, 13, 10, 0, 0)
    );

    expect(lead?.sourceId).toBe("talentcom-photo-jobs");
    expect(lead?.author).toBe("Pottery Barn");
    expect(lead?.metadata?.postedAtKnown).toBe(true);
    expect(lead?.metadata?.requiresWorkAuthorizationCheck).toBe(true);
  });

  it("drops Talent.com stale and noisy photo roles", () => {
    expect(
      talentComJobToLead(
        {
          id: "tc-old",
          source_title: "Photo Retoucher",
          source_link: "https://example.com/old",
          source_jobdesc_text: "Retouch photos.",
          system_date_found: "2023-09-06T14:58:05Z"
        },
        "photo retoucher",
        Date.UTC(2026, 5, 13, 10, 0, 0)
      )
    ).toBeUndefined();
    expect(
      talentComJobToLead({
        id: "tc-booth",
        source_title: "Photo Booth Technician",
        source_link: "https://example.com/booth",
        source_jobdesc_text: "Run a photo booth at events.",
        system_date_found: new Date().toISOString()
      })
    ).toBeUndefined();
    expect(
      talentComJobToLead(
        {
          id: "tc-local",
          source_title: "Photo Retoucher",
          source_link: "https://example.com/local",
          source_location: "Las Vegas, NV, United States",
          source_jobdesc_text: "Retouch product imagery, post-production, Photoshop cleanup, and color correction.",
          enrich_geo_remote: "no",
          system_date_found: "2026-05-27T04:59:10Z"
        },
        "photo retoucher",
        Date.UTC(2026, 5, 13, 10, 0, 0)
      )
    ).toBeUndefined();
    expect(
      talentComJobToLead({
        id: "tc-editor",
        source_title: "Associate Photo Editor",
        source_link: "https://example.com/editor",
        source_jobdesc_text: "Select images for digital publishing and editorial newsletters.",
        system_date_found: new Date().toISOString()
      })
    ).toBeUndefined();
  });

  it("parses Mediabistro cards with relative dates", () => {
    const jobs = parseMediabistroJobs(`
      <li class="min-w-0"><a class="group block h-[400px]" href="/jobs/3540033067-photoshop-retoucher-graphic-designer">
        <div class="flex items-center justify-between gap-4 pb-2">
          <p class="text-base leading-7 truncate font-semibold">Icreatives</p>
          <p class="text-sm leading-5 truncate text-muted-foreground">3 days ago</p>
        </div>
        <h3 class="text-lg leading-snug font-semibold md:text-xl line-clamp-1">Photoshop Retoucher / Graphic Designer</h3>
        <p class="text-base leading-7 mt-2 truncate font-semibold">$32-$38/hr</p>
        <use href="/_static/sprite.svg#map-pin"></use><p class="text-sm leading-5 truncate">Los Angeles, CA, USA</p>
        <p class="text-sm leading-5 mt-auto line-clamp-2 pt-4 text-muted-foreground">Remote Freelance Photo-Retoucher for ecommerce product imagery.</p>
      </a></li>
    `);

    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      id: "3540033067",
      title: "Photoshop Retoucher / Graphic Designer",
      company: "Icreatives",
      relativeDate: "3 days ago",
      salary: "$32-$38/hr",
      location: "Los Angeles, CA, USA"
    });
  });

  it("parses Mediabistro relative dates", () => {
    const nowMs = Date.UTC(2026, 5, 13, 10, 0, 0);

    expect(mediabistroRelativeDateToIso("3 days ago", nowMs)).toEqual({
      postedAt: "2026-06-10T10:00:00.000Z",
      known: true
    });
    expect(mediabistroRelativeDateToIso("yesterday", nowMs)).toEqual({
      postedAt: "2026-06-12T10:00:00.000Z",
      known: true
    });
  });

  it("keeps direct Mediabistro retoucher roles", () => {
    const lead = mediabistroJobToLead(
      {
        id: "mb-1",
        title: "Photoshop Retoucher / Graphic Designer",
        company: "Icreatives",
        relativeDate: "3 days ago",
        location: "Los Angeles, CA, USA",
        salary: "$32-$38/hr",
        description: "Remote Freelance Photo-Retoucher for high-volume product imagery and Photoshop cleanup.",
        url: "https://www.mediabistro.com/jobs/mb-1"
      },
      "retoucher",
      Date.UTC(2026, 5, 13, 10, 0, 0)
    );

    expect(lead?.sourceId).toBe("mediabistro-photo-jobs");
    expect(lead?.postedAt).toBe("2026-06-10T10:00:00.000Z");
    expect(lead?.budget).toBe("$32-$38/hr");
    expect(lead?.metadata?.requiresWorkAuthorizationCheck).toBe(true);
  });

  it("drops Mediabistro noisy photo/video and stale roles", () => {
    expect(
      mediabistroJobToLead({
        id: "mb-video",
        title: "Video Producer",
        relativeDate: "today",
        description: "Produce multimedia stories with photo and video assets.",
        url: "https://www.mediabistro.com/jobs/mb-video"
      })
    ).toBeUndefined();
    expect(
      mediabistroJobToLead({
        id: "mb-editor",
        title: "Photo Editor",
        relativeDate: "today",
        description: "Select editorial images for newsletters and article packages.",
        url: "https://www.mediabistro.com/jobs/mb-editor"
      })
    ).toBeUndefined();
    expect(
      mediabistroJobToLead(
        {
          id: "mb-old",
          title: "Senior Retoucher",
          relativeDate: "6 months ago",
          description: "High-end photo retouching.",
          url: "https://www.mediabistro.com/jobs/mb-old"
        },
        "retoucher",
        Date.UTC(2026, 5, 13, 10, 0, 0)
      )
    ).toBeUndefined();
  });

  it("parses 24 Seven Talent cards and detail dates", () => {
    const jobs = parseTwentyFourSevenJobs(`
      <div id="div_block-4-1801-1" class="ct-div-block" data-id="div_block-4-1801">
        <h2 data-id="headline-7-1801"><span data-id="span-11-1801">Photo Retoucher</span></h2>
        <div data-id="text_block-14-1801"><span>Seattle</span>, <span>WA</span></div>
        <div data-id="text_block-21-1801">Salary: <span data-id="span-23-1801">$35/hour - $40/hour</span></div>
        <span data-id="span-2901-1802">Freelance Photo <strong>Retoucher</strong> for fashion and beauty imagery.</span>
        <a href="https://www.24seventalent.com/job/photo-retoucher-510879/">Read More</a>
        <a href="https://www.24seventalent.com/job/photo-retoucher-510879/#job__application">Apply Now</a>
      </div>
    `);
    const date = parseTwentyFourSevenPublishedAt(`
      <script type="application/ld+json">
        {"@context":"https://schema.org","@graph":[{"@type":"WebPage","datePublished":"2026-05-22T23:02:03+00:00"}]}
      </script>
    `);

    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      id: "510879",
      title: "Photo Retoucher",
      location: "Seattle, WA",
      salary: "$35/hour - $40/hour",
      url: "https://www.24seventalent.com/job/photo-retoucher-510879/",
      applyUrl: "https://www.24seventalent.com/job/photo-retoucher-510879/#job__application"
    });
    expect(date).toEqual({
      postedAt: "2026-05-22T23:02:03.000Z",
      known: true
    });
  });

  it("keeps direct 24 Seven Talent retoucher roles with known dates", () => {
    const lead = twentyFourSevenJobToLead(
      {
        id: "510967",
        title: "Retoucher (Fashion Apparel Brand)",
        location: "Northridge, CA",
        salary: "$50,000/year - $55,000/year",
        description: "Ecommerce Photo Retoucher for high-volume product imagery and Photoshop cleanup.",
        url: "https://www.24seventalent.com/job/retoucher-fashion-apparel-brand-510967/",
        applyUrl: "https://www.24seventalent.com/job/retoucher-fashion-apparel-brand-510967/#job__application"
      },
      { postedAt: "2026-05-27T04:17:37.000Z", known: true },
      "retoucher",
      Date.UTC(2026, 5, 13, 10, 0, 0)
    );

    expect(lead?.sourceId).toBe("twentyfour-seven-photo-jobs");
    expect(lead?.postedAt).toBe("2026-05-27T04:17:37.000Z");
    expect(lead?.budget).toBe("$50,000/year - $55,000/year");
    expect(lead?.metadata?.requiresWorkAuthorizationCheck).toBe(true);
  });

  it("drops 24 Seven Talent noisy and unknown-date roles", () => {
    expect(
      twentyFourSevenJobToLead(
        {
          id: "24-noise",
          title: "Photo Producer",
          description: "Coordinate photographers, studios, and retouchers.",
          url: "https://www.24seventalent.com/job/photo-producer-1/"
        },
        { postedAt: new Date().toISOString(), known: true }
      )
    ).toBeUndefined();
    expect(
      twentyFourSevenJobToLead(
        {
          id: "24-unknown-date",
          title: "Photo Retoucher",
          description: "Retouch ecommerce photos.",
          url: "https://www.24seventalent.com/job/photo-retoucher-2/"
        },
        { postedAt: new Date().toISOString(), known: false }
      )
    ).toBeUndefined();
  });

  it("parses Aquent frontend search options", () => {
    const options = parseAquentOptions(`
      <script>
        var aqJobsOptions = {"elasticHost":"https://elastic.example.com:443","elasticJobIndex":"jobs-global","elasticAPIKey":"public-key"};
      </script>
    `);

    expect(options).toEqual({
      elasticHost: "https://elastic.example.com:443",
      elasticJobIndex: "jobs-global",
      elasticAPIKey: "public-key"
    });
  });

  it("keeps direct Aquent image retoucher roles", () => {
    const lead = aquentHitToLead(
      {
        _id: "210222",
        _source: {
          job_title: "Senior Image Retoucher",
          job_description:
            "<p>Perform high-end image retouching, color correction, image reconstruction, and Photoshop cleanup for ecommerce catalog photography.</p>",
          job_id: "210222",
          location: "Corte Madera, California; Onsite",
          posted_date: "2026-05-18T18:41:45+00:00",
          placement_type: "Temporary",
          offsite_preference: "Onsite",
          friendly_salary: "$50-75 Hourly",
          application_url: "https://talent.aquent.com/quick-apply/210222/start?locale=en_US"
        }
      },
      "retoucher",
      Date.UTC(2026, 5, 13, 10, 0, 0)
    );

    expect(lead?.sourceId).toBe("aquent-photo-jobs");
    expect(lead?.postedAt).toBe("2026-05-18T18:41:45.000Z");
    expect(lead?.budget).toBe("$50-75 Hourly");
    expect(lead?.metadata?.requiresWorkAuthorizationCheck).toBe(true);
  });

  it("drops Aquent photo tech and retouching equipment manager roles", () => {
    expect(
      aquentHitToLead({
        _id: "210625",
        _source: {
          job_title: "Photo Tech Specialist",
          job_description: "Support photo shoots, equipment, capture workflows, and studio operations.",
          posted_date: new Date().toISOString(),
          application_url: "https://talent.aquent.com/quick-apply/210625/start?locale=en_GB"
        }
      })
    ).toBeUndefined();
    expect(
      aquentHitToLead({
        _id: "210701",
        _source: {
          job_title: "Photo & Retouching Equipment Manager",
          job_description: "Manage photo and retouching equipment for a production studio.",
          posted_date: new Date().toISOString(),
          application_url: "https://talent.aquent.com/quick-apply/210701/start?locale=en_US"
        }
      })
    ).toBeUndefined();
  });

  it("keeps direct Robert Half photo retoucher roles", () => {
    const lead = robertHalfJobToLead({
      unique_job_number: "rh-1",
      jobtitle: "Product Photo Retoucher",
      functional_role: "Photo Retoucher",
      description:
        "Support a high-volume eCommerce photography team with product retouching, color correction, shadow removal, and image cleanup.",
      skills: "Advanced Adobe Photoshop and product retouching portfolio.",
      date_posted: new Date().toISOString(),
      date_end: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      country: "US",
      city: "Austin",
      stateprovince: "TX",
      remote: "No",
      emptype: "Temp",
      job_detail_url: "https://www.roberthalf.com/us/en/job/austin-tx/product-photo-retoucher/rh-1"
    });

    expect(lead?.sourceId).toBe("roberthalf-photo-jobs");
    expect(lead?.metadata?.requiresWorkAuthorizationCheck).toBe(true);
  });

  it("drops Robert Half graphic designer roles even when photo retouching appears in the body", () => {
    const lead = robertHalfJobToLead({
      unique_job_number: "rh-2",
      jobtitle: "Graphic Designer",
      functional_role: "Graphic Designer",
      description: "Retouch and enhance product photography plus create digital campaigns, layouts, and social media assets.",
      skills: "Adobe Photoshop, Illustrator, InDesign.",
      date_posted: new Date().toISOString(),
      job_detail_url: "https://www.roberthalf.com/us/en/job/whippany-nj/graphic-designer/rh-2"
    });

    expect(lead).toBeUndefined();
  });

  it("parses Robert Half initialResults JavaScript string escapes", () => {
    const parsed = robertHalfInitialResults(`
      <script>
        aemSettings.rh_job_search.initialResults = JSON.parse('{\\x22data\\x22:{\\x22jobs\\x22:[{\\x22jobtitle\\x22:\\x22Product Photo Retoucher\\x22,\\x22boiler_plate\\x22:\\x22<h3 class=\\\\\\x22rh-display-3\\\\\\x22>Text<\\\\/h3>\\x22}]} }');
      </script>
    `);

    expect(parsed?.data?.jobs?.[0]?.jobtitle).toBe("Product Photo Retoucher");
  });

  it("keeps direct Freelancer photo retouching projects", () => {
    const lead = freelancerProjectToLead(
      {
        id: 101,
        title: "Food & Beverage Photo Retouching",
        description: "Need a retoucher for food photo retouching, color correction, and background cleanup.",
        time_submitted: Math.floor(Date.now() / 1000),
        budget: { minimum: 50, maximum: 120 },
        currency: { sign: "$" }
      },
      "photo retouching"
    );

    expect(lead?.sourceId).toBe("freelancer-projects");
    expect(lead?.budget).toBe("$50-120");
  });

  it("keeps Freelancer product background removal projects", () => {
    const lead = freelancerProjectToLead(
      {
        id: 102,
        title: "Product Photo Background Removal & Touch-Up",
        description: "Remove backgrounds from product photos and lightly touch up ecommerce images.",
        time_submitted: Math.floor(Date.now() / 1000)
      },
      "background removal"
    );

    expect(lead?.sourceId).toBe("freelancer-projects");
  });

  it("parses Guru relative and absolute dates", () => {
    const nowMs = Date.UTC(2026, 5, 13, 16, 0, 0);

    expect(guruRelativeDateToIso("18 hrs ago", nowMs)).toEqual({
      postedAt: "2026-06-12T22:00:00.000Z",
      known: true
    });
    expect(guruRelativeDateToIso("on May 28, 2026", nowMs)).toEqual({
      postedAt: "2026-05-28T12:00:00.000Z",
      known: true
    });
  });

  it("keeps direct Guru photo background removal projects", () => {
    const jobs = parseGuruJobs(`
      <div class="record jobRecord" data-gid="2118777">
        <div class="jobRecord__meta">
          Posted <strong>18 hrs ago</strong>
          &middot;
          <strong>31</strong> Quotes Received
        </div>
        <h2 class="jobRecord__title">
          <a href="/jobs/image-background-removal/2118777&SearchUrl=search.aspx?">Image Background Removal</a>
        </h2>
        <div class="jobRecord__budget">
          <strong>Fixed Price</strong>
        </div>
        <p>Send before <strong>Jul 12, 2026</strong></p>
        <p class="jobRecord__desc" v-pre>I have between 11 and 50 product photos that need a clean, uniform look for my online store. Each image needs the subject isolated and placed on a pure white background.</p>
      </job-record>
    `);
    const lead = guruJobToLead(jobs[0], Date.UTC(2026, 5, 13, 16, 0, 0));

    expect(lead?.sourceId).toBe("guru-photo-retouch-jobs");
    expect(lead?.externalId).toBe("2118777");
    expect(lead?.postedAt).toBe("2026-06-12T22:00:00.000Z");
    expect(lead?.deadline).toBe("Jul 12, 2026");
    expect(lead?.metadata?.quotes).toBe(31);
  });

  it("drops Guru generic design projects from broad skills", () => {
    const lead = guruJobToLead(
      {
        id: "2118759",
        title: "Graphics designer for small business.",
        body: "I am looking for the versatile graphics designer who can perform multiple tasks for a small business.",
        url: "https://www.guru.com/jobs/graphics-designer-for-small-business/2118759",
        postedLabel: "12 hrs ago",
        skillPage: "background-design"
      },
      Date.UTC(2026, 5, 13, 16, 0, 0)
    );

    expect(lead).toBeUndefined();
  });

  it("drops Freelancer marketplace automation projects that mention photos", () => {
    const lead = freelancerProjectToLead(
      {
        id: 103,
        title: "eBay Listing Automation Developer",
        description:
          "Build automation for product uploads, product photos, SEO descriptions, pricing, and inventory management.",
        time_submitted: Math.floor(Date.now() / 1000)
      },
      "product photo editing"
    );

    expect(lead).toBeUndefined();
  });

  it("drops Freelancer social media roles that mention image editing tools", () => {
    const lead = freelancerProjectToLead(
      {
        id: 104,
        title: "Social Media Management For Fashion Brand",
        description:
          "Manage Instagram, affiliate outreach, daily posts, captions, and Canva/Photoshop content for a fashion brand.",
        time_submitted: Math.floor(Date.now() / 1000)
      },
      "photoshop editing"
    );

    expect(lead).toBeUndefined();
  });

  it("drops Freelancer product photography requests", () => {
    const lead = freelancerProjectToLead(
      {
        id: 105,
        title: "Simple Product Photo",
        description: "Need someone to take a simple product photo. No editing or retouching required.",
        time_submitted: Math.floor(Date.now() / 1000)
      },
      "product photo editing"
    );

    expect(lead).toBeUndefined();
  });

  it("drops Freelancer mixed retouch and video projects", () => {
    const lead = freelancerProjectToLead(
      {
        id: 106,
        title: "Photo Retouch, Reels, Video Editing",
        description: "Need photo retouching plus reels and video editing for social media.",
        time_submitted: Math.floor(Date.now() / 1000)
      },
      "photo retouching"
    );

    expect(lead).toBeUndefined();
  });

  it("drops Freelancer AI design projects with photo enhancement wording", () => {
    const lead = freelancerProjectToLead(
      {
        id: 107,
        title: "Photo Enhancement & AI Design",
        description: "Create AI design assets and enhanced marketing visuals.",
        time_submitted: Math.floor(Date.now() / 1000)
      },
      "photo enhancement"
    );

    expect(lead).toBeUndefined();
  });

  it("drops Freelancer Etsy listing creation projects with incidental product photos", () => {
    const lead = freelancerProjectToLead(
      {
        id: 108,
        title: "Etsy Listing Creation for Crafts",
        description:
          "You will receive high-resolution product photos and basic details. Create keyword-rich titles, descriptions, tags, categories, optimized photo sequence, alt text, and Etsy SEO listings.",
        time_submitted: Math.floor(Date.now() / 1000)
      },
      "product photo editing"
    );

    expect(lead).toBeUndefined();
  });

  it("drops Freelancer full-service ad production projects with incidental retouched stills", () => {
    const lead = freelancerProjectToLead(
      {
        id: 109,
        title: "Full-Service Commercial Ad Production",
        description:
          "Need on-location photography, cinematic video capture, final cut, color-accurate photo retouching, seamless video editing, sound design, ProRes exports, and licensed music/SFX stems.",
        time_submitted: Math.floor(Date.now() / 1000)
      },
      "photo retouching"
    );

    expect(lead).toBeUndefined();
  });

  it("drops Freelancer audio noise reduction projects that say remove background noise", () => {
    const lead = freelancerProjectToLead(
      {
        id: 110,
        title: "Noise Reduction for Interview Audio",
        description:
          "I need an audio editor to remove background noise from a noisy interview audio file and enhance voice clarity while minimizing traffic noise.",
        time_submitted: Math.floor(Date.now() / 1000)
      },
      "background removal"
    );

    expect(lead).toBeUndefined();
  });

  it("keeps direct EntertainmentCareers photo retoucher jobs with known dates", () => {
    const [searchJob] = parseEntertainmentCareersSearch(
      `
        <div class="result_block">
          <div class="result_title"><b>1.</b>&nbsp;
            <a href="/universal-music-group/photo-retoucher/job/518708/"><span class="highlight">Photo</span> <span class="highlight">Retoucher</span></a>
          </div>
          <div class="result-company">Universal Music Group</div>
          <div class="result-location"><span class="loc-label">Market:</span> Philadelphia <span class="loc-label">Location:</span> Philadelphia, PA</div>
          <div class="result-dateline">May 25, 2026</div>
          <div class="context"><span class="desc-chip">Full Time Job</span>Sitting within the Post Production team, this role ensures visual consistency across photographic outputs.</div>
        </div>
      `,
      "photo-retoucher"
    );
    const detail = parseEntertainmentCareersDetail(
      `
        <script type="application/ld+json">
          {
            "@type": "JobPosting",
            "title": "Photo Retoucher",
            "description": "Execute high-quality photo retouching across e-commerce product imagery, color correction, compositing, background cleanup, and advanced retouching.",
            "datePosted": "2026-05-25",
            "hiringOrganization": { "name": "Universal Music Group" },
            "jobLocation": { "address": { "addressLocality": "Philadelphia", "addressRegion": "PA", "addressCountry": "US" } }
          }
        </script>
      `,
      searchJob
    );
    const lead = entertainmentCareersJobToLead(detail, Date.parse("2026-06-13T12:00:00.000Z"));

    expect(searchJob.title).toBe("Photo Retoucher");
    expect(lead?.sourceId).toBe("entertainmentcareers-photo-retouch");
    expect(lead?.postedAt).toBe("2026-05-25T12:00:00.000Z");
    expect(lead?.author).toBeUndefined();
    expect(lead?.metadata?.company).toBe("Universal Music Group");
    expect(lead?.body).toContain("background cleanup");
  });

  it("drops EntertainmentCareers publicist and editorial photo editor roles", () => {
    const detail = parseEntertainmentCareersDetail(
      `
        <script type="application/ld+json">
          {
            "@type": "JobPosting",
            "title": "Senior Publicist and Photo Editor",
            "description": "Oversee production photography strategy, publicity assets, media relations, social platform planning, and digital editorial judgement.",
            "datePosted": "2026-06-10",
            "hiringOrganization": { "name": "The Walt Disney Studios" }
          }
        </script>
      `,
      {
        id: "520752",
        title: "Senior Publicist and Photo Editor",
        company: "The Walt Disney Studios",
        postedAt: "2026-06-10T12:00:00.000Z",
        body: "Oversee production photography strategy and publicity assets.",
        url: "https://www.entertainmentcareers.net/the-walt-disney-studios/senior-publicist-and-photo-editor/job/520752/",
        query: "photo-editor"
      }
    );

    expect(entertainmentCareersJobToLead(detail, Date.parse("2026-06-13T12:00:00.000Z"))).toBeUndefined();
  });

  it("keeps active Useme retouch jobs from listing cards", () => {
    const [job] = parseUsemeJobs(`
      <article class="job">
        <div class="job__headline g-4">
          <strong aria-label="Dominik Rokita">Dominik Rokita</strong>
          <div class="job__header-details job__header-details--offers"><span>4</span></div>
          <div class="job__header-details--date job__header-details"><span>29 days left</span></div>
        </div>
        <div class="job__content position-relative">
          <a href="/en/jobs/retuszer-zdjec-ekspert-photoshop,119780/" class="stretched-link job__title mb-0 pb-0 job__title-link">Retuszer Zdjęć (Ekspert Photoshop)</a>
          <p class="mb-0 pb-0">Poszukuję freelancera do profesjonalnej edycji serii zdjęć, retusz portretów, twarzy i włosów w Adobe Photoshop.</p>
        </div>
        <footer class="job__details">
          <div class="job__category"><a><p>Photography</p></a></div>
          <div class="job__budget" aria-label="Budget"><span class="job__budget-value">Negotiable</span></div>
        </footer>
      </article>
    `);
    const lead = usemeJobToLead(job, "retusz zdjęć", Date.parse("2026-06-13T12:00:00.000Z"), 20);

    expect(job.title).toBe("Retuszer Zdjęć (Ekspert Photoshop)");
    expect(job.daysLeft).toBe(29);
    expect(lead?.sourceId).toBe("useme-photo-retouch-jobs");
    expect(lead?.postedAt).toBe("2026-06-13T12:00:00.000Z");
    expect(lead?.author).toBe("Dominik Rokita");
    expect(lead?.deadline).toBe("29 days left");
  });

  it("drops finished Useme retouch jobs", () => {
    const [job] = parseUsemeJobs(`
      <article class="job">
        <div class="job__header-details--date job__header-details job__header-details--closed"><span>Finished</span></div>
        <a href="/en/jobs/professional-photo-retoucher,119001/" class="job__title-link">Professional photo retoucher</a>
        <p class="mb-0 pb-0">Packshot, clothing, people, photomontages, jewelry and wedding retouching.</p>
      </article>
    `);

    expect(usemeJobToLead(job, "photo retouching", Date.parse("2026-06-13T12:00:00.000Z"), 20)).toBeUndefined();
  });

  it("drops broad Useme creative and video jobs", () => {
    const [job] = parseUsemeJobs(`
      <article class="job">
        <div class="job__header-details--date job__header-details"><span>29 days left</span></div>
        <a href="/en/jobs/social-media-content-editor,120111/" class="job__title-link">Social Media Content Editor (Premiere Pro + Adobe Express)</a>
        <p class="mb-0 pb-0">Monthly Instagram production, reels, video editing, social media content and occasional Photoshop templates.</p>
      </article>
    `);

    expect(usemeJobToLead(job, "photoshop", Date.parse("2026-06-13T12:00:00.000Z"), 20)).toBeUndefined();
  });

  it("parses OnlineJobs.ph dates using UTC data-temp-2", () => {
    expect(onlineJobsPhDateToIso("2026-05-27 07:10:23", "2026-05-26 23:10:23")).toEqual({
      postedAt: "2026-05-26T23:10:23.000Z",
      known: true
    });
  });

  it("keeps direct OnlineJobs.ph photo retoucher roles", () => {
    const [job] = parseOnlineJobsPhJobs(`
      <!-- Start -->
      <a href="/jobseekers/job/Photo-Retoucher-1655686" style="text-decoration: none;color:inherit;">
        <div class="jobpost-cat-box latest-job-post card-hover-default">
          <h4 class="fs-16 fw-700">Photo Retoucher <span class="badge any mt-md-0">Gig</span></h4>
          <p class="fs-13 mb-0" data-temp="2026-05-27 07:10:23" data-temp-2="2026-05-26 23:10:23">
            <em>Posted on 2026-05-27 07:10:23</em>
          </p>
          <dd class="col">see per-image rates above</dd>
          <div class="desc fs-14 d-none d-sm-block">
            We are a US-based medical spa looking for a skilled, detail-oriented photo editor to retouch a batch of brand photos for our website.
            The look we want is clean, bright, and natural color and tone correction work.
          </div>
          <div class="job-tag">
            <a class="badge">Photoshop</a><a class="badge">Lightroom</a><a class="badge">Photo Retouching</a>
          </div>
        </div>
      </a>
      <!-- End -->
    `);
    const lead = onlineJobsPhJobToLead(job, "photo retoucher", Date.parse("2026-06-13T12:00:00.000Z"));

    expect(job.title).toBe("Photo Retoucher");
    expect(job.employmentType).toBe("Gig");
    expect(job.tags).toContain("Photo Retouching");
    expect(lead?.sourceId).toBe("onlinejobsph-photo-jobs");
    expect(lead?.postedAt).toBe("2026-05-26T23:10:23.000Z");
    expect(lead?.metadata?.countryFocus).toBe("Philippines");
    expect(lead?.metadata?.requiresAccountCheck).toBe(true);
  });

  it("drops OnlineJobs.ph photographer and broad VA/video roles", () => {
    const [photographer] = parseOnlineJobsPhJobs(`
      <!-- Start -->
      <a href="/jobseekers/job/PhotographerPhoto-Editor-1650000">
        <h4 class="fs-16 fw-700">Photographer/Photo Editor (Seasonal) <span class="badge part-time">Part Time</span></h4>
        <p class="fs-13 mb-0" data-temp="2026-06-13 08:00:00" data-temp-2="2026-06-13 00:00:00"></p>
        <div class="desc fs-14">Take product photos on-site and perform light edits.</div>
        <div class="job-tag"><a class="badge">Photography</a><a class="badge">Photo Editing</a></div>
      </a>
      <!-- End -->
    `);
    const [videoVa] = parseOnlineJobsPhJobs(`
      <!-- Start -->
      <a href="/jobseekers/job/Photo-Editor-VA-1650001">
        <h4 class="fs-16 fw-700">Photo Editor VA <span class="badge full-time">Full Time</span></h4>
        <p class="fs-13 mb-0" data-temp="2026-06-13 08:00:00" data-temp-2="2026-06-13 00:00:00"></p>
        <div class="desc fs-14">Manage product listings, Canva social posts, reels, video editing and customer support.</div>
        <div class="job-tag"><a class="badge">Canva</a><a class="badge">Video Editing</a></div>
      </a>
      <!-- End -->
    `);

    expect(onlineJobsPhJobToLead(photographer, "photo editor", Date.parse("2026-06-13T12:00:00.000Z"))).toBeUndefined();
    expect(onlineJobsPhJobToLead(videoVa, "photo editor", Date.parse("2026-06-13T12:00:00.000Z"))).toBeUndefined();
  });
});
