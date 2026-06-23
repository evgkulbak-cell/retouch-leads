# Feed bridges for closed sources

Feed bridge нужен для источников, где бот не должен логиниться в чужой аккаунт или обходить ограничения площадки: Upwork, Fiverr Briefs, email alerts, личные кабинеты, приватные парсеры и Make/Zapier/Firecrawl-сценарии.

## Если нет API-ключей

Минимально затратный путь не Brave/Firecrawl, а `custom-retouch-feeds` или event ingest:

- job-alert/email notification -> Make/Zapier/email parser -> `POST /admin/ingest/email`;
- маленький разрешенный scraper/ручной отбор -> JSON/RSS файл -> `CUSTOM_RETOUCH_FEED_URLS`;
- любой партнерский backend -> `POST /admin/ingest/leads`.

Brave полезен как дешевый discovery-слой по публичным страницам. Firecrawl может быстро тратить кредиты, поэтому для пилота его лучше держать выключенным или ставить большой интервал. Adzuna, Jooble, Threads и SuperJob без своих ключей не включаются напрямую; вместо них используйте no-key RU слой, Brave или custom/email bridge.

## Быстрая проверка

Проверить поисковые API до включения в рабочий цикл:

```bash
npm run search:validate -- --source brave
npm run search:validate -- --source firecrawl
npm run search:validate -- --source brave --query '"photo retoucher" freelance job'
```

Команда читает `BRAVE_SEARCH_API_KEY` или `FIRECRAWL_API_KEY` из `.env/.env.local`, прогоняет результаты через тот же фильтр, что и автопостинг, и печатает первые релевантные лиды со score, датой, заголовком и ссылкой.

После записи ключа в `.env` API перечитывает project env по изменению файла. Для Brave/Firecrawl не нужен рестарт бота: можно сразу запускать `/fat_check brave`, `/fat_check firecrawl`, `/fat_sources`, `npm run sources:fat-check -- --source brave` или `--source firecrawl`.

По умолчанию search-слой ищет не один широкий запрос, а набор прямых hiring-фраз: `photo retoucher freelance job`, `freelance photo retoucher needed`, `retoucher wanted photo`, `looking for a photo editor retouching`, `product/ecommerce/real estate photo editor`, `background removal photo editing needed`. Набор можно переопределить через `BRAVE_SEARCH_QUERIES` и `FIRECRAWL_SEARCH_QUERIES`.

Для контроля расходов автосбор Brave/Firecrawl не идет на каждом market-loop. Отдельные интервалы `BRAVE_SEARCH_MIN_INTERVAL_MINUTES` и `FIRECRAWL_SEARCH_MIN_INTERVAL_MINUTES` по умолчанию равны 360 минутам. При дефолтных 13 queries это 52 Brave request/day и около 104 Firecrawl credits/day, если оба источника включены круглосуточно. Для экономного пилота включайте Brave первым, а Firecrawl оставляйте выключенным или ставьте интервал 720-1440 минут.

Exit code:

- `0` - API-ключ работает и найден хотя бы один релевантный результат.
- `1` - нет ключа или неверные аргументы.
- `3` - API доступен, но текущие запросы не дали релевантных свежих заявок после фильтра.

Проверить один URL до добавления в `.env`:

```bash
npm run feed:validate -- --source upwork --url https://example.com/upwork-feed.json
npm run feed:validate -- --source fiverr --url https://example.com/fiverr-briefs.json
npm run feed:validate -- --source custom --url https://example.com/retouch-rss.xml
npm run feed:validate -- --source custom --url data/custom-retouch-feed.json
```

Проверить URL, уже записанные в `.env`:

```bash
npm run feed:validate -- --source upwork
npm run feed:validate -- --source fiverr
npm run feed:validate -- --source custom
```

Команда печатает:

- `parsed` - сколько записей удалось прочитать из RSS/Atom/JSON.
- `relevant` - сколько записей прошло текущий retouch score `>=35`.
- первые подходящие лиды со score, датой, заголовком и ссылкой.

Exit code:

- `0` - feed читается и дает релевантные заявки.
- `1` - нет URL или неверные аргументы.
- `2` - feed прочитан, но записей не найдено.
- `3` - записи есть, но фильтр ретуши ничего не пропустил.

## Подключение

После успешной проверки добавить URL в `.env`:

```dotenv
UPWORK_FEED_URLS=https://example.com/upwork-feed.json
FIVERR_BRIEFS_FEED_URLS=https://example.com/fiverr-briefs.json
CUSTOM_RETOUCH_FEED_URLS=https://example.com/retouch-rss.xml
```

Несколько URL можно разделять запятыми или переносами строк. Для `CUSTOM_RETOUCH_FEED_URLS`, `UPWORK_FEED_URLS` и `FIVERR_BRIEFS_FEED_URLS` также поддерживаются `file://` URL и project-relative пути внутри репозитория:

```dotenv
CUSTOM_RETOUCH_FEED_URLS=data/custom-retouch-feed.json
```

Локальные feed-файлы специально ограничены папкой проекта. Удобный дешевый сценарий: Make/Zapier/любой маленький парсер пишет JSON в `data/custom-retouch-feed.json`, а бот читает его регулярным market-loop без Brave/Firecrawl/API-ключей.

Если bridge закрыт токеном:

```dotenv
UPWORK_FEED_AUTH_HEADER=Authorization: Bearer <token>
FIVERR_BRIEFS_FEED_AUTH_HEADER=X-Feed-Token: <token>
CUSTOM_RETOUCH_FEED_AUTH_HEADER=Authorization: Bearer <token>
```

Значения секретов не выводить в чат и не коммитить.

## JSON формат

Поддерживаются массив, `{ "items": [...] }`, `{ "jobs": [...] }`, `{ "leads": [...] }`, `{ "posts": [...] }`, `{ "results": [...] }`, `{ "data": [...] }`.

Минимальный объект:

```json
{
  "items": [
    {
      "id": "upwork-123",
      "title": "Photo retoucher needed for ecommerce catalog",
      "body": "Need skin cleanup, color correction and background cleanup for 40 product photos.",
      "url": "https://example.com/job/123",
      "postedAt": "2026-06-14T10:00:00Z",
      "budget": "$120"
    }
  ]
}
```

Поддерживаемые aliases:

- Заголовок: `title`, `name`, `subject`, `headline`, `jobTitle`.
- Текст: `body`, `description`, `summary`, `content`, `text`, `message`, `details`.
- Ссылка: `url`, `link`, `href`, `webUrl`, `jobUrl`, `applyUrl`.
- Дата: `postedAt`, `pubDate`, `publishedAt`, `published`, `createdAt`, `datePosted`, `updatedAt`.
- Бюджет: `budget`, `price`, `rate`, `pay`, `compensation`.
- ID: `id`, `guid`, `externalId`, `uid`.

## RSS/Atom

Поддерживаются обычные RSS `item` и Atom `entry`. Нужны `title`, желательно `link`, `description`, `guid`, `pubDate`.

## Как это применять к жирным источникам

Upwork и Fiverr лучше подключать не прямым бот-логином, а через один из bridge-слоев:

- официальный/разрешенный API или saved-search feed, если он доступен;
- email/job alert parser в Make/Zapier/Mailgun/SendGrid;
- внешний scraper/Firecrawl/Apify/свой worker, который отдает чистый JSON feed;
- ручной или партнерский backend, который шлет заявки в `POST /admin/ingest/leads`.

Как только feed URL появляется и проходит `feed:validate`, источник перестает быть `waiting` и входит в быстрый market-loop. Send-only loop проверяет сохраненные заявки каждые 5 секунд, поэтому webhook/ingest заявки уходят в Telegram почти сразу.

Для webhook/email production-готовность подтверждается отдельно:

```dotenv
INGEST_WEBHOOK_TOKEN=<strong-random-token>
PRODUCTION_EVENT_INGEST_READY=true
```

Ставить `PRODUCTION_EVENT_INGEST_READY=true` нужно только после того, как внешний bridge реально настроен и умеет отправлять в `POST /admin/ingest/leads` или `POST /admin/ingest/email`. Иначе `production:readiness` не будет считать event ingest полноценным expansion source.
