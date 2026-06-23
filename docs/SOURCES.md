# Источники заявок

## Быстрый приоритет

| Приоритет | Источник | Метод | Комментарий |
| --- | --- | --- | --- |
| 1 | Telegram-каналы и чаты с вакансиями | Bot API / разрешенный доступ / ручной импорт | Самый практичный RU-слой. Нужны конкретные каналы и правила доступа. |
| 1 | Ручной импорт | Форма админа / CSV | Нужен сразу, потому что часть заявок приходит из закрытых соцсетей и личных сообщений. |
| 1 | External webhook ingest | `POST /admin/ingest/leads` | Универсальный вход для Make/Zapier/email parser/своих скриптов. Нужен для источников, где нельзя безопасно парсить личный кабинет напрямую. |
| 1 | Email/job alert ingest | `POST /admin/ingest/email` | Событийный вход для Upwork/Fiverr/Indeed/LinkedIn/Google Alerts и других писем. Удобен для источников без надежного публичного API: automation присылает письмо, бот забирает заявку через send-only контур. |
| 1 | Custom retouch feeds | `CUSTOM_RETOUCH_FEED_URLS` RSS/Atom/JSON | Подключен как универсальный feed-слой для Google Alerts, официальных RSS job board'ов, Make/Zapier/email-parser JSON и небольших публичных досок. Каждый элемент проходит общий retouch scoring. |
| 2 | Kwork Projects | Публичная биржа проектов / initial state страницы | Подключен. Фильтруем скорингом, ссылка ведет на страницу проекта. |
| 2 | FL.ru | Публичные проекты / JSON-LD ItemList | Подключен. Фильтруем скорингом, ссылка ведет на страницу проекта. |
| 2 | Freelance.ru | Публичные задания HTML | Подключен. Фильтруем скорингом, ссылка ведет на страницу задания. |
| 2 | FreelanceJob | Публичные проекты и вакансии HTML | Подключен. Фильтруем скорингом, ссылка ведет на страницу отклика. |
| 2 | Weblancer | Публичная категория `Обработка фотографий` | Подключен. Берем открытые проекты из state страницы категории, закрытые заказы не импортируем. |
| 2 | Freelancer | Public projects API | Подключен как EN-источник с пометкой abroad-only; не показывать как рабочий канал для резидентов РФ. |
| 2 | Guru photo retouching jobs | Публичные skill/subcategory страницы Guru | Подключен как EN marketplace-источник. Берем только узкие Photo/Image Restoration & Editing, Photo Retouching, Object Removal, Ghost Mannequin страницы с датой публикации. |
| 2 | EntertainmentCareers photo retouch jobs | Публичный поиск + detail `JobPosting` JSON-LD | Подключен как EN entertainment/music job-board слой. Live-проверка 2026-06-13: последний прямой `Photo Retoucher` от 2026-05-25; auto-post не шлет старше 72 часов, но источник поймает следующие роли. |
| 2 | Upwork photo jobs | Configured RSS/Atom/JSON feed | Подключен как feed-слой `UPWORK_FEED_URLS`; нужен approved API/job-alert bridge. Все заявки помечаются как abroad-only. |
| 2 | Fiverr photo briefs | Configured RSS/Atom/JSON feed | Подключен как feed-слой `FIVERR_BRIEFS_FEED_URLS`; нужен аккаунтный Briefs/email/automation bridge. Все заявки помечаются как abroad-only. |
| 2 | Truelancer | Публичная категория `Photo Image Editing` | Подключен как EN-источник на проверку; перед реальным откликом нужно проверить аккаунт и payout. |
| 2 | PeoplePerHour | Публичная категория `Image Editing` | Подключен как EN-источник на проверку; перед реальным откликом нужно проверить аккаунт и payout. |
| 2 | Twine | Публичные SSR-данные ролей `Photoshop Editor` / `Image Editor` | Подключен как EN-источник на проверку; берем только `active` заявки. Часть откликов может требовать Twine Pro или внешний apply. |
| 2 | Himalayas | Официальный публичный `/jobs/api/search` | Подключен как EN-источник вакансий/контрактов по `photo editor`, `retoucher`, `photo editing`; video/graphic/multimedia/volunteer шум отсекается до импорта. |
| 2 | Hubstaff Talent photo jobs | Публичная XHR-выдача `search/jobs` | Подключен как EN remote marketplace/job-board слой по `photo retouching/photo editor`; прямой контакт/оплата обычно договариваются вне Hubstaff Talent. |
| 2 | Dribbble Jobs | Публичная HTML-выдача jobs | Подключен как EN creative job-board слой. Берем только прямые `Photo Retoucher/Photo Editor/Image Editor` заголовки; generic Photoshop/design не импортируем. |
| 2 | DesignCrowd Photoshop jobs | Публичная HTML-выдача open jobs | Подключен как EN marketplace-слой без ключа. Live-проверка 2026-06-14: сайт доступен, текущие open jobs свежие, но в основном logo/graphic/banner; коннектор импортирует только прямые `photo retouch/photo editing/Photoshop` заявки и отсекает дизайн-шум. |
| 2 | Reed.co.uk photo retouch jobs | Публичная Next.js jobs-страница | Подключен как UK job-board слой без ключа. Live-проверка 2026-06-14: страница `photo-retoucher-jobs` доступна и содержит JSON с датами/зарплатами, но текущая выдача шумит `Optical Assistant`, `Photographer`, `Videographer`, `Artworker`; коннектор импортирует только direct `retoucher/photo editor` роли с remote/hybrid сигналом. |
| 2 | Workable photo jobs | Публичный Jobs by Workable API | Подключен как no-key foreign job-board слой. Live-проверка 2026-06-14: `/api/v1/jobs?query=photo%20editor` вернул 66 результатов, `/api/v1/jobs?query=photo%20retoucher` вернул 18; коннектор импортирует только `remote/TELECOMMUTE` прямые `Retoucher/Photo Editor` роли с retouching/background removal/color correction сигналами. |
| 2 | FashionUnited photo jobs | Публичные SSR Apollo данные FashionUnited US/UK | Подключен как EN fashion job-board слой по `retoucher/photo retoucher`. Берем только роли с известной `publishedAt`; tailoring/atelier/design/video шум отсекается. |
| 2 | Fashion Workie retouch jobs | Публичный `listing-search` + detail pages | Подключен как EN/UK fashion job-board слой по `retoucher/retouch`. Берем только прямые Retoucher роли с `article:published_time`; photographer/graphic/video шум отсекается. |
| 2 | Coroflot retoucher jobs | Публичная Coroflot Design Jobs выдача + detail pages | Подключен как EN creative job-board слой. Берем только retoucher/photo editor роли, где detail подтверждает digital imaging/photo retouching; generic design/producer/photo-shoot шум отсекается. |
| 2 | Jobicy | Официальный публичный API remote jobs | Подключен как низкочастотный EN job-board слой по design/multimedia с жестким фильтром `photo retoucher/photo editor`. Из-за правил Jobicy дергаем API не чаще раза в 4 часа. |
| 2 | Arbeitnow | Публичный job board API | Подключен как низкочастотный EN/EU job-board слой с жестким фильтром `photo retoucher/photo editor/image editing`. Дергаем API не чаще раза в 1 час. |
| 2 | WorkingNomads | Публичный JSON API remote jobs | Подключен как низкочастотный EN job-board слой. Live-проверка 2026-06-13: API доступен, прямых retouch/photo-editing вакансий в текущих 48 job нет, поэтому источник мониторит будущие прямые роли без шума. |
| 2 | Adzuna | Official Jobs API | Подключен как `waiting`-источник: после `ADZUNA_APP_ID` и `ADZUNA_APP_KEY` ищет EN photo retoucher/editor вакансии по странам из `ADZUNA_COUNTRIES`. |
| 2 | Jooble | REST API | Подключен как `waiting`-источник: после `JOOBLE_API_KEY` ищет EN photo retoucher/editor вакансии по локациям из `JOOBLE_LOCATIONS`. |
| 2 | SuperJob | Official SuperJob API | Подключен как `waiting`-источник: после `SUPERJOB_API_APP_ID` ищет RU вакансии ретушера/обработки фото через `/2.0/vacancies/`, без HTML-скрапинга сайта. |
| 2 | HH retoucher vacancies | Публичная SSR-выдача HH.ru | Подключен без API-ключа: официальный API из текущей среды дает `403`, поэтому читаем публичный search HTML с embedded vacancy JSON, датами `publicationTime` и строгим фильтром прямой ретуши. |
| 2 | Zarplata.ru retoucher jobs | Публичная SSR-выдача Zarplata.ru | Подключен как HH-подобный RU job-board слой по ретушерам/обработке фото, с тем же строгим фильтром title/body и датами публикации. |
| 2 | Behance Jobs | Публичный `joblist` search + detail pages | Подключен как EN job-board слой по `photo retoucher/photo editor`. Берем только вакансии с известной `Date Posted` и прямым retouch/photo совпадением. |
| 2 | PowerToFly photo jobs | Публичный jobs search API | Подключен как no-key EN job-board мониторинг. Live-проверка 2026-06-14: API доступен и дает даты, но текущая выдача по `photo retoucher` широкая (`Art Director`, `Photographer`). Коннектор импортирует только прямые retoucher/photo editor роли и отсекает этот шум. |
| 2 | SimplyHired photo jobs | Публичная remote search выдача `__NEXT_DATA__` | Подключен как EN job-board слой по `photo retoucher/photo editor/retouching`. Проверяем каждые 5 минут; mixed video/photo, video editor и generic design отсекаются. |
| 2 | Talent.com photo jobs | Публичная remote search выдача Next.js flight data | Подключен как EN job-board слой по `photo retoucher/digital retoucher/photo editor/retouching`. Берем только карточки с известной `system_date_found`; photo booth/sales/technician/photographer/video шум отсекается. |
| 2 | Mediabistro photo jobs | Публичная job search выдача | Подключен как EN job-board слой по `retoucher/photo editor retoucher`. Берем только карточки с известной относительной датой; photographer/video/producer/manager шум отсекается. |
| 2 | Major Players photo jobs | Публичная Webflow jobs-страница | Подключен как UK creative staffing слой без ключа. Live-проверка 2026-06-14: `/en/jobs` доступна, содержит датированные карточки (`June 12, 2026`) с location/salary/type/description; текущая выдача широкая (`Growth Content Executive`, `Senior Account Manager`), поэтому коннектор импортирует только прямые `Retoucher/Photo Editor/Image Editor` роли. |
| 2 | 24 Seven Talent photo jobs | Публичный WP Grid Builder endpoint + detail `datePublished` | Подключен как EN staffing/job-board слой. Берем только прямые роли `Photo Retoucher/Retoucher`; producer/video/coordinator шум отсекается. |
| 2 | Artisan Talent photo jobs | Публичный Bullhorn public-rest API | Подключен как EN staffing/job-board слой. Берем только прямые роли `Photo Retoucher/Retoucher/Photo Editor/Image Editor`; текущий broad photo/photoshop шум отсекается. |
| 2 | Robert Half photo jobs | Публичная jobs-страница со встроенным `initialResults` JSON | Подключен как EN staffing/job-board слой. Берем только роли, где title или `functional_role` прямо `Photo Retoucher` / `Photo Editor`; generic design/video/editor отсекаются. |
| 2 | Careerjet photo retoucher jobs | Публичная HTML-выдача `photo/digital retoucher` | Подключен как EN job-board слой. Live-проверка 2026-06-13 показала прямые photo/digital retoucher роли; свежесть считаем по `today/yesterday/N days ago`. |
| 2 | Workana | Публичная выдача `Photo Editing` | Подключен как EN/LatAm marketplace-источник на проверку; есть шум по дизайну/3D, фильтруем скорингом. |
| 2 | Remotive | Публичные occupation-страницы | Подключен как EN remote job источник по `photo retoucher/editor`; ведем на Remotive для атрибуции. |
| 2 | Virtual Vocations | Публичные RSS по `remote photo retoucher/editor` + JobPosting страницы | Подключен как EN-вакансии; дату берем со страницы вакансии из schema.org `JobPosting`. |
| 2 | We Work Remotely photo jobs RSS | Публичный Design Jobs RSS | Подключен как строгий EN remote job-board мониторинг. Live-проверка 2026-06-13: RSS доступен и свежий, текущие 23 вакансии без прямых retouch/photo-editor совпадений, поэтому источник сейчас дает 0 без шума. |
| 2 | RemoteOK | Публичный JSON feed `remote-photoshop-jobs.json` | Подключен с жестким локальным фильтром по photo/retouch; может отдавать 0 лидов, если в текущем feed нет прямых задач. |
| 2 | RemoteRocketship latest photo jobs | Публичная Next.js-выдача latest remote jobs | Подключен как no-key EN remote job-board мониторинг. Live-проверка 2026-06-14: главная страница доступна и содержит свежие карточки с `created_at`, но выдача общая (`Product Marketing Manager`, `Attorney`, `Territory Manager`), поэтому коннектор импортирует только прямые `photo retoucher/photo editor/image editor` роли и отсекает sales/marketing/design/video/photographer шум. |
| 2 | Free-lance.ua | Публичная категория `Ретуширование/Коллажи` | Подключен как UA/RU-источник на проверку; импортируем только свежие карточки. |
| 2 | Kadrof | Публичная категория `Фотография, ретушь` | Подключен как низкочастотная доска вакансий/проектов. |
| 2 | Remote-job | Публичный поиск вакансий | Подключен как источник удаленных вакансий ретушеров. |
| 2 | Avito retoucher jobs | Публичная выдача `/all/vakansii/tag/retusher` + detail `JobPosting` | Подключен как no-key RU job-board слой. Берем только свежие вакансии с известной датой публикации; памятники, ритуальные услуги, видео, продавцов и общую съемку отсекаем. |
| 2 | Useme photo retouch jobs | Публичный листинг `/en/jobs/?query=...` | Подключен осторожно как EN/PL marketplace-источник: detail закрыт Cloudflare, поэтому берем только активные карточки листинга с прямой ретушью/фотообработкой и большим остатком дедлайна; `Finished` не импортируем. |
| 2 | OnlineJobs.ph photo jobs | Публичная job search выдача | Подключен осторожно как EN job-board слой по `photo retoucher/photo editor`. Live-выдача датирована, но площадка фокусируется на Филиппинах, поэтому в боте стоит проверка аккаунта/страны/payout. |
| 2 | If You Could retoucher jobs | Публичный HTML + detail `JobPosting` JSON-LD | Подключен осторожно как EN creative job-board слой. Live-проверка 2026-06-13: есть `Senior Retoucher` от `2026-06-01`, но это London `[On-site]`, поэтому текущая карточка отсекается; будущие remote retoucher/photo editor роли будут импортироваться. |
| 2 | Telegram public watchlist | Публичные HTML-ленты `t.me/s` | Подключен список открытых каналов с вакансиями/фриланс-заказами. Чаты и закрытые каналы требуют добавления бота или отдельного доступа. |
| 2 | Threads keyword search | Official Threads API `/keyword_search` | Подключен как официальный API-источник, но требует `THREADS_ACCESS_TOKEN` с `threads_basic` и `threads_keyword_search`. |
| 2 | Reddit PhotoshopRequest | Public Atom/RSS feed now, official Data API later | Отключен из основной ленты: много конкурсных задач в комментариях и AI-ответов, качество для учеников нестабильное. |
| 3 | VK / публичные сообщества | API, если доступен под задачу | Нужна проверка конкретных методов и ограничений. |
| 3 | Instagram / Taplink / GetCourse | Ручной импорт или партнерский доступ | Автоматический парсинг рискованный; лучше фиксировать лиды вручную или через форму. |

## Premium source policy

Проверка:

```bash
npm run sources:policy-audit
```

Эта команда фиксирует рабочую политику источников:

- RU layer должен оставаться подключенным: Telegram watchlist, HH/Zarplata/Rabota/GorodRabot/Avito/Careerist/Rabota1000/Trudvsem/Kadrof/Remote-job.
- Foreign high-value layer должен оставаться подключенным: remote job boards, creative staffing, fashion/retouch job boards, official/search/API/feed bridges.
- Low-end или geo-risk marketplaces не должны попадать в premium autopost без ручного решения: `upwork-photo-jobs`, `fiverr-photo-briefs`, `freelancer-projects`, `guru-photo-retouch-jobs`, `truelancer-photo-editing`, `peopleperhour-image-editing`, `workana-photo-editing`, `designcrowd-photoshop-jobs`, `onlinejobsph-photo-jobs`.
- Waiting expansion bridges должны быть видимы как ожидающие настройки, а не как “готовое покрытие”: custom feeds, Brave, Firecrawl, Threads, Upwork/Fiverr feeds, Adzuna, Jooble, SuperJob.

Идея простая: бот может собирать широкий research-слой, но premium-лента для ретушеров не должна автоматически забиваться дешевыми bidding marketplaces, country-restricted источниками или шумом по дизайну/видео/AI.

## Запросы для поиска

RU:

- `ретушер нужен`
- `ищу ретушера`
- `ретушь фото`
- `обработка фото`
- `предметная ретушь`
- `ретушь портретов`
- `ретушь каталога`
- `ретушер удаленно`

EN:

- `photo retoucher needed`
- `looking for photo editor`
- `portrait retouching`
- `skin retouching`
- `product photo editing`
- `ecommerce photo retouch`
- `wedding photo editing`
- `Photoshop retouching job`

Threads:

- `ищу ретушера`
- `нужен ретушер`
- `нужна ретушь`
- `ретушь фото`
- `обработка фото`
- `обработка фотографий`
- `обработать фото`
- `фотошоп фото`
- `цветокоррекция фото`
- `предметная ретушь`
- `ретушь портретов`
- `каталожная ретушь`
- `восстановить фото`
- `убрать фон фото`
- `удалить блик`
- `убрать блики`
- `заменить фон фото`
- `убрать предмет с фото`
- `реставрация фото`
- `обтравка фото`
- topic tags: `ретушь`, `ретушер`
- `looking for photo editor`
- `need photo editor`
- `photo retoucher needed`
- `photo retouching job`
- `photoshop help paid`
- `edit my photo paid`
- `product photo retouching`
- `portrait retouching`
- `skin retouching`
- `photo restoration`
- `wedding photo editing`
- `background removal photo`
- `color correction photo`
- `ecommerce photo retouch`
- topic tags: `photoediting`, `photoretouching`, `retouching`, `photoshop`

Threads-коннектор по умолчанию проверяет 6 ключей за один сбор и ротирует список через `data/threads-state.json`. При интервале бота 5 минут это около 1 728 запросов в сутки, ниже лимита Meta 2 200 запросов на пользователя за rolling 24 часа.

## Подключенный Telegram watchlist

Сейчас в автоматический публичный мониторинг входят:

- `@vakansi_rus`
- `@free_Design1`
- `@seaofwork`
- `@freelanceoffer`
- `@designodromo`
- `@ReferensFreelance`
- `@designerworkchat`
- `@FreelanceMirr`
- `@neurodromo`
- `@FreelanceBay`
- `@workinbrand`
- `@prodnn`
- `@freten`
- `@hyperappstore`
- `@sova_freelance`
- `@freelancetaverna`
- `@workDesignIT`
- `@freelance_zakazy`
- `@freelance_design_work`
- `@kwork_informer`
- `@kwork_market`
- `@yyyyelizs5smm_vakansii`
- `@FreelancehuntProjects`
- `@aivacansii`
- `@aivacancychannel`
- `@clientsworks`

`@design_work_finder` пока не подключен: через публичную ленту `t.me/s/design_work_finder` нет доступных постов. `@FreelanceMirr` был в списке дважды, в коде оставлен один раз.

Дополнительно включен keyword search по публичным `t.me/s/<channel>?q=...` для каналов, где ретушные заявки встречаются не в каждом последнем посте:

- `@designerworkchat`
- `@myeventhunter`
- `@mirkreatorovjob`
- `@metaboxwork`
- `@SearchDesignerr`
- `@pnshygf`
- `@uidesingn`

Ключи Telegram keyword search:

- `#ретушер`
- `#ретушь`
- `ретушер`
- `ретушёр`
- `ретушь фото`
- `ретушь портретов`
- `ретушь каталога`
- `обработка фото`
- `обработка фотографий`
- `обработать фото`
- `цветокоррекция фото`
- `убрать фон`
- `удалить фон`
- `заменить фон`
- `убрать блики`
- `удалить блики`
- `убрать предмет`
- `восстановить фото`
- `реставрация фото`
- `обтравка фото`

Telegram-коннектор не импортирует посты старше 45 дней, чтобы keyword search не подтягивал устаревшие вакансии из истории канала. Для keyword search дополнительно отсекаются явные не-ретушные роли вроде фотографа на съемку, видеографа и вокала.

В focused keyword-слой также входит `@sova_freelance`: live-проверка 2026-06-14 по `ретушер` нашла свежие заявки от 06 и 10 июня 2026 на глубокую портретную ретушь и fashion/catalog ретушь. Для этого канала дополнительно отсекаются дизайнеры карточек товаров/маркетплейсов и AI-задачи с раздеванием/дорисовкой тела.

Если Telegram-пост является подборкой вакансий, коннектор режет его на секции по ролям и импортирует только ретушерские секции с полезным описанием. Это нужно, чтобы не терять строку `#ретушер` внутри поста с дизайнерами/SMM/видео и одновременно не тянуть `#контентменеджер`, фотографа или пустой заголовок без деталей.

Новые Telegram-источники можно добавлять без правки кода:

- `TELEGRAM_PUBLIC_EXTRA_CHANNELS` - добавить каналы к основной проверке последних публичных постов.
- `TELEGRAM_KEYWORD_EXTRA_CHANNELS` - добавить каналы, где нужно искать только по ретушным ключам через `t.me/s/<channel>?q=...`.
- `TELEGRAM_KEYWORD_EXTRA_QUERIES` - добавить новые ключи, например `ретушь каталога`, `photo retouch`, `skin retouch`.
- `TELEGRAM_FOCUSED_KEYWORD_EXTRA_CHANNELS` - добавить каналы во второй, более легкий keyword-слой. Он использует короткий набор сильных ключей и подходит для broad-каналов, которые иногда дают ретушные заявки, но не должны умножаться на весь список запросов.
- `TELEGRAM_FOCUSED_KEYWORD_EXTRA_QUERIES` - добавить ключи именно для focused-слоя.

Значения можно писать через запятую или с новой строки. Форматы `channel`, `@channel`, `https://t.me/channel`, `https://t.me/s/channel` нормализуются автоматически.

Для узкого тестового запуска есть override-переменные:

- `TELEGRAM_PUBLIC_CHANNELS`
- `TELEGRAM_KEYWORD_CHANNELS`
- `TELEGRAM_KEYWORD_QUERIES`
- `TELEGRAM_FOCUSED_KEYWORD_CHANNELS`
- `TELEGRAM_FOCUSED_KEYWORD_QUERIES`

Если override-переменная задана, она полностью заменяет дефолтный список соответствующего типа. В рабочей ленте обычно использовать именно `*_EXTRA_*`, чтобы не потерять базовые источники.

## Состояние настройки источников

В `/sources`, `/status` и `npm run bot:status` есть отдельное состояние `waiting`. Это не ошибка источника, а честный сигнал, что коннектор подключен в продукте, но ждет внешний доступ:

- `upwork-photo-jobs` ждет `UPWORK_FEED_URLS`;
- `fiverr-photo-briefs` ждет `FIVERR_BRIEFS_FEED_URLS`;
- `custom-retouch-feeds` ждет `CUSTOM_RETOUCH_FEED_URLS`;
- `brave-search-retouch-jobs` ждет `BRAVE_SEARCH_API_KEY`;
- `firecrawl-search-retouch-jobs` ждет `FIRECRAWL_API_KEY`;
- `threads-keyword-search` ждет `THREADS_ACCESS_TOKEN`, если токен не выдан.
- `adzuna-photo-jobs` ждет `ADZUNA_APP_ID` и `ADZUNA_APP_KEY`;
- `jooble-photo-jobs` ждет `JOOBLE_API_KEY`;
- `superjob-retoucher-jobs` ждет `SUPERJOB_API_APP_ID`.

Такие источники не должны считаться сломанными, но и не должны считаться полноценным покрытием до настройки feed/email/API bridge.

После пилотной обратной связи мусорные источники отключать через `DISABLED_SOURCE_IDS` в `.env`, например:

```dotenv
DISABLED_SOURCE_IDS=telegram-public-watchlist,peopleperhour-image-editing
```

Или без правки `.env` через админские команды в Telegram:

```text
/disable_source telegram-public-watchlist
/enable_source telegram-public-watchlist
```

Runtime-список хранится в `data/disabled-sources.json`. Оба способа выключают сбор и ручной `/admin/collect/:sourceId`, но не удаляют исторические лиды и не требуют редактировать длинные списки `BOT_AUTO_POST_*_SOURCE_IDS`.

Для premium-ленты есть более мягкий режим: `BOT_AUTO_POST_EXCLUDE_SOURCE_IDS`. Он не выключает источник полностью, но не дает его лидам попадать в автопост подписчикам. По умолчанию туда стоит выносить источники, которые не подходят для РФ или дают много дешевых заявок: `upwork-photo-jobs`, `fiverr-photo-briefs`, `freelancer-projects`, `guru-photo-retouch-jobs`, `truelancer-photo-editing`, `peopleperhour-image-editing`, `workana-photo-editing`, `designcrowd-photoshop-jobs`, `onlinejobsph-photo-jobs`.

## Дополнительный ресерч 2026-06-10

Проверены новые источники для ретуши и обработки фото:

| Источник | Статус | Что делать |
| --- | --- | --- |
| Weblancer `obrabotka-fotografii-21` | Подключен | Держать в активной ленте, потому что страница отдает открытые проекты без браузерной автоматизации. |
| Telegram `@findretoucher` | Не подключать | Последний видимый пост в публичной ленте: 2025-08-18, это не свежая заявка, а пост про интенсив. Источник неактуален. |
| Telegram `@Rueventjob`, `@talentedpeoples` | Не подключать в автоленту | В последних публичных постах есть свежие broad design/visual вакансии, но не прямые заявки на услуги ретуши. Можно оставить только для ручного мониторинга. |
| Telegram `@designwork_vacansii`, `@workzilla_vacancies` | Не подключать | В последних 20 публичных постах нет прямых ретушных заявок; `@workzilla_vacancies` дает много нерелевантного шума. |
| Telegram keyword search: `@myeventhunter`, `@designerworkchat`, `@mirkreatorovjob`, `@metaboxwork`, `@SearchDesignerr`, `@pnshygf`, `@uidesingn`; focused `@sova_freelance` | Подключен | Проверяем через `t.me/s/<channel>?q=...`, потому что прямые ретушные заявки часто не попадают в последние 20 постов широкой ленты. `@sova_freelance` подключен в focused-слой по сильным ключам после live-проверки свежих ретушных заявок 2026-06-06 и 2026-06-10. |
| Free-lance.ua `retushirovaniekollazhi` | Подключен | Страница доступна и содержит ретушную категорию; импортируем свежие проекты. |
| Kadrof `work/cat43` | Подключен | Есть категория для фотографов/ретушеров, поток редкий; источник низкоприоритетный. |
| Twine `jobs/photoshop-editors`, `jobs/image-editors` | Подключен | В SSR-данных есть активные свежие заявки, включая ретушь/Lightroom/photo editor. Импортируем только `active`, не expired/inactive. |
| Himalayas `/jobs/api/search` | Подключен | Официальный API, по `q=photo retoucher`, `q=photo editor`, `q=retoucher` возвращает релевантные вакансии/контракты. Live-проверка 2026-06-14: широкий параметр `query` возвращает общий поток, поэтому коннектор использует только `q`; после ужесточения фильтра live-smoke дает 4 прямые Photo Editor роли вместо video/graphic/multimedia/volunteer шума. |
| Hubstaff Talent `search/jobs` | Подключен | Live-проверка 2026-06-13: публичная XHR-выдача по `photo retouching`/`photo editor` доступна, есть прямые `Photo Editor` карточки. Mixed `Photo & Video`, motion/social/design роли отсекаются. Из-за 429 держим cooldown 30 минут и на rate-limit возвращаем кеш без красного статуса. |
| Dribbble Jobs | Подключен | Live-проверка 2026-06-13: публичная jobs-страница доступна и дает серверный HTML со списком, remote и относительными датами. По `photoshop` свежая выдача сейчас в основном graphic design, поэтому коннектор импортирует только прямые photo/retoucher/image editor заголовки. |
| DesignCrowd Photoshop jobs | Подключен | Live-проверка 2026-06-14: `https://www.designcrowd.com/jobs/open/` доступен и содержит свежие open-проекты с deadline; `https://www.designcrowd.com/jobs/open/graphicdesign/photoshop/` сейчас отдает старые closed Photoshop jobs, поэтому источник включен только со строгим фильтром и не импортирует logo/banner/graphic/private noise. |
| Reed.co.uk photo retouch jobs | Подключен | Live-проверка 2026-06-14: `https://www.reed.co.uk/jobs/photo-retoucher-jobs` доступен без ключа, в `__NEXT_DATA__` есть `searchResults.jobs`, `dateCreated`, `salaryFrom/salaryTo`, `remoteWorkingOption` и URL вакансии. Текущие результаты в основном нерелевантные optical/photo/video роли, поэтому фильтр требует прямой retoucher/photo-editor title и remote/hybrid. |
| SkipTheDrive photo jobs | Подключен строгим фильтром | Live-проверка 2026-06-14: публичный search `https://www.skipthedrive.com/?s=photo+retoucher&orderby=date` доступен, карточки содержат `article`, `time datetime`, компанию, relative date и ссылку. Текущая выдача по `photo retoucher` дает старую/шумную `Photographer/Photo Editor`, а по `photo editor` много editorial/AI trainer шума, поэтому коннектор импортирует только прямые `Photo Retoucher/Digital Retoucher/Photo Editor` роли с retouch/photo-editing сигналом. |
| FashionUnited US/UK | Подключен | Live-проверка 2026-06-13: SSR Apollo state доступен без браузерной автоматизации. US: последняя релевантная `Photography Retoucher` от Pacsun опубликована `2026-05-07`; UK: `Retoucher` от Yours опубликована `2026-05-18`. Оба источника подключены для покрытия, но сейчас не дают автопостов в окне 72 часа. |
| Fashion Workie | Подключен | Live-проверка 2026-06-13: `listing-search?search_api_views_fulltext=retouch` доступен; найдена прямая роль `Junior Retoucher` от AYBL, опубликована `2026-05-27`, detail содержит e-commerce imagery, retouch product images, colour correction, Photoshop/Lightroom/Capture One. Старше 72ч, поэтому не автопостится сейчас, но источник подключен для новых ролей. |
| Coroflot Design Jobs | Подключен | Live-проверка 2026-06-13: рабочий параметр поиска `keywords=retoucher`; найдена прямая роль `APPARATUS Retoucher` в New York с датой `Apr 10` и описанием digital imaging/retouching/brand photography/color correction. Старая для автопоста 72ч, но источник подключен для мониторинга новых вакансий. |
| Jobicy API | Подключен | Официальный публичный API. Live-проверка `design`/`design-multimedia` отдает данные, но есть просьба не дергать часто, поэтому источник низкочастотный и фильтр жесткий. |
| Arbeitnow API | Подключен | Публичный job board API. Live-проверка отдает свежую выдачу; импортируем только прямые photo retoucher/editor/image editing совпадения, потому что общая лента широкая. |
| WorkingNomads API | Подключен | Live-проверка 2026-06-13: публичный `/api/exposed_jobs/` доступен и отдает 48 свежих remote jobs, но прямых retouch/photo-editing совпадений сейчас нет. Подключен как строгий мониторинг будущих ролей. |
| Adzuna Jobs API | Подключен как waiting | Официальная документация требует `app_id` и `app_key`; после настройки ключей можно легально искать по `photo retoucher`, `photo editor`, `retoucher` в выбранных странах. |
| Jooble REST API | Подключен как waiting | Официальная страница API требует запросить ключ; после настройки `JOOBLE_API_KEY` можно легально искать по photo retoucher/editor ключам. |
| Behance Jobs `joblist` | Подключен | Live-проверка 2026-06-11: публичная выдача по `photo retoucher` доступна, импортированы 2 релевантные вакансии; последняя видимая дата публикации `2026-05-24`, поэтому в автопост не попадает из-за окна 72 часа. |
| Built In remote jobs | Подключен строгим фильтром | Live-проверка 2026-06-14: `https://builtin.com/jobs/remote?search=photo%20editor` доступен и содержит датированную карточку `Contract Commercial Video & Photo Editor` от `2026-06-09`, но это mixed video/motion роль. Коннектор подключен как no-key мониторинг будущих прямых photo retoucher/photo editor ролей и отсекает video/motion/UX/graphic/design noise. |
| PowerToFly jobs search | Подключен строгим фильтром | Live-проверка 2026-06-14: `https://powertofly.com/api/v1/jobs/search/?keywords=photo%20retoucher&location=Remote` доступен и возвращает `published_on`, но текущие результаты broad/noise (`Art Director`, `Photographer`). Коннектор подключен как no-key монитор будущих прямых remote photo retoucher/photo editor ролей и отсекает photographer/video/art director/legal/accounting/editorial noise. |
| SimplyHired remote search | Подключен | Live-проверка 2026-06-11: публичная remote-выдача доступна, последняя подходящая свежая заявка `Remote Wedding Photo Editor / Lightroom Editor` опубликована `2026-06-08`. После ужесточения фильтра mixed video/photo карточки больше не импортируются как активные лиды. |
| Talent.com remote search | Подключен | Live-проверка 2026-06-13: импортировано 4 прямые роли `Imaging Specialist / Photo Retoucher`, `Senior Retoucher`, `Digital Retoucher`, `Sr. Digital Retoucher`; самая свежая `2026-05-27`, поэтому источник подключен для покрытия, но сейчас не дает автопостов в окне 72 часа. |
| Mediabistro job search | Подключен | Live-проверка 2026-06-13: импортировано 16 прямых ролей, включая `Photoshop Retoucher / Graphic Designer` (`3 days ago`, $32-$38/hr), `Freelance Retoucher` (`10 days ago`), `Remote Photo Retoucher`. Новые публикации ловятся минутным market-контуром. |
| 24 Seven Talent job search | Подключен | Live-проверка 2026-06-13: публичный HTML пустой, но доступен WP Grid Builder endpoint. Detail-страницы дают `datePublished`; найдены прямые роли `Photo Retoucher`, `Retoucher (Fashion Apparel Brand)`, `Retoucher`, самая свежая `2026-05-27`, поэтому источник подключен для покрытия, но сейчас не дает автопостов в окне 72 часа. |
| Artisan Talent Bullhorn public-rest | Подключен | Live-проверка 2026-06-13: `https://artisantalent.com/wp-content/themes/artisan2017/career-portal/src/app.json` открыл corpToken `16o7d`, public-rest `https://public-rest42.bullhornstaffing.com/rest-services/16o7d` доступен. По `retouch/retoucher` сейчас 0, broad `photo/photoshop` дает только `Graphic Designer`, `Trailer Editor`, `Art Director`, поэтому коннектор подключен со строгим title/category-фильтром и сейчас не должен импортировать шум. |
| Aquent job search | Подключен | Live-проверка 2026-06-13: страница `find-work` содержит публичный frontend Elastic endpoint. Импортируется `Senior Image Retoucher`, posted `2026-05-18`, `$50-75 Hourly`; свежие шумные карточки `Photo Tech Specialist` и `Photo & Retouching Equipment Manager` отсекаются title-фильтром. |
| Robert Half Jobs | Подключен | Live-проверка 2026-06-11: встроенный `initialResults` доступен, импортируется `Product Photo Retoucher` с датой публикации `2026-05-29`. Свежих до 72 часов нет, поэтому текущая карточка не идет в автопост. |
| Careerjet `photo-retoucher-jobs`, `digital-retoucher-jobs` | Подключен | Live-проверка 2026-06-13: импортировано 14 прямых ролей `Senior Photo Retoucher`, `Photo Retoucher`, `Digital Retoucher`, `Automotive Retoucher`, `Color Retoucher`; последняя видимая свежесть `10 days ago` (`2026-06-03`), поэтому пока источник полезен для покрытия, но не дает автопостов в окне 72 часа. |
| Workana `jobs?skills=photo-editing` | Подключен | Страница отдает SSR props с проектами и датами `Yesterday`, `4 weeks ago`; импортируем свежие до 90 дней. |
| Working Nomads API | Не подключать активным | Публичный `/api/exposed_jobs/` доступен, но live-проверка 2026-06-11 дала 0 совпадений по retouch/photo editor. |
| YouDo, Freelancehunt, Remote.co | Не подключать из текущей среды | Live-проверка 2026-06-11: YouDo `403 Доступ ограничен`, Freelancehunt `403 Just a moment`, Remote.co `403 Access Denied`. |
| Creative Circle | Не подключать активным | Live-проверка 2026-06-13: `/jobs` возвращает 404, sitemap содержит только pages/posts/our_work, `wp-json` search по `retoucher` не возвращает вакансии. Подходит только для ручной проверки/job alerts, пока нет публичной job-ленты. |
| Useme jobs | Подключен осторожно | Live-проверка 2026-06-13: правильный параметр поиска `query`, например `/en/jobs/?query=retusz%20zdj%C4%99%C4%87&order_by=-published_on`, возвращает релевантные карточки `Retuszer Zdjęć`, `Professional photo retoucher`, `Retouching of product photos`, но часть уже `Finished`. Detail-страницы из текущей среды отдают Cloudflare `403`, точной даты публикации в карточке нет, только `days left`. Поэтому коннектор берет только активные карточки листинга, отбрасывает `Finished`, требует прямой retouch/photo signal и большой остаток дедлайна; дата для автопоста помечается как `first_seen_active_listing`. |
| OnlineJobs.ph job search | Подключен осторожно | Live-проверка 2026-06-13: публичный поиск `jobkeyword=photo+retoucher` возвращает 31 результат, `photo+editor` - 299, `photo+editing` - 300. В выдаче есть прямые карточки `Wedding Photo Editor`, `Photo Retoucher`, `Social Media Photo Retoucher`, `Architecture & Interiors Photo Retoucher`, `Freelance Photo Editor / Retoucher`; `Wedding Photo Editor` опубликована `2026-06-11 11:31:28` PH time (`2026-06-11T03:31:28Z`) и была автоотправлена ботом после импорта. Коннектор импортирует только датированные прямые роли, photographer/video/graphic design/VA шум отсекает. |
| If You Could Jobs | Подключен осторожно | Live-проверка 2026-06-13: поиск `retoucher` отдает `Senior Retoucher` / Eursa Major; detail содержит `JobPosting.datePosted=2026-06-01`, `validThrough=2026-07-01` и прямой email в How to apply. Карточка `London [On-site]` и текст `based at our London studio`, поэтому фильтр не импортирует ее в автопост. |
| Designhill jobs | Не подключать активным | Live-проверка 2026-06-13: `/jobs?search=photo retouching` отдает landing/JS-страницу без пригодных публичных job-cards для парсинга; `retouch` найден только в URL/скриптах, не как свежая заявка. |
| Reed.co.uk `photo-retoucher-jobs` | Подключен строгим фильтром | Live-проверка 2026-06-14: страница доступна, но фактические карточки по запросу дают много `Optical Assistant`, `Photographer & Videographer`, `Artworker` и другой не-ретушный шум. Коннектор оставлен активным только для прямых `retoucher/photo editor` ролей с remote/hybrid сигналом. |
| Business of Fashion Careers | Не подключать активным | Live-проверка 2026-06-13: HTML доступен и `Keywords` работает, но `retoucher` возвращает fashion-retouche/atelier роли, а `photo retoucher`/`digital retoucher` в текущей выдаче не дает прямых photo-retouch вакансий; риск системного шума выше пользы. |
| Craigslist gigs RSS/search | Не подключать из текущей среды | Live-проверка 2026-06-14: HTML search по `photo retoucher` открывается, но RSS/search feed для автоматического сбора возвращает `blocked`. Без стабильного разрешенного feed/API не подключаем. |
| Mandy jobs | Не подключать из текущей среды | Live-проверка 2026-06-14: Cloudflare block на jobs/search. Использовать только job-alert/manual bridge, если появится разрешенный доступ. |
| ProductionBase | Не подключать активным | Live-проверка 2026-06-14: keyword `retoucher` возвращает общую media jobs ленту, а прямой `/film-tv-jobs/retoucher` не дает пригодной публичной выдачи. `retouch` встречается в метаданных/фильтрах, а не как свежая ретушная карточка. |
| Jobspresso | Не подключать активным | Live-проверка 2026-06-14: WP Job Manager AJAX и RSS по `photo retoucher`/`retoucher` доступны, но возвращают 0 matching records; `photo editor` RSS возвращает старую/noisy editorial карточку `Picture Desk Editor` от `2024-08-25`, не ретушь. Источник можно вернуть к проверке только если появятся прямые свежие ретушные вакансии. |
| StyleCareers | Не подключать активным | Live-проверка 2026-06-14: HTML и RSS доступны, даты свежие, но поиск по `retoucher` возвращает retail/sales/design выдачу и рекламные top jobs; RSS query не фильтрует надежно. Для автоленты источник даст системный шум. |
| Freelancehunt search | Не подключать из текущей среды | Live-проверка 2026-06-14: `/projects?q=ретушь` и `/projects?q=retouch` возвращают Cloudflare challenge. Без официального API/feed или разрешенного bridge не подключаем. |
| RemoteHub / FlexJobs / FreelanceJobOpenings / Startup.jobs | Не подключать из текущей среды | Live-проверка 2026-06-14: RemoteHub возвращает CloudFront 403, FlexJobs рвет HTTP/2 stream, FreelanceJobOpenings ведет на JS-lander без данных, Startup.jobs закрыт Cloudflare. Использовать только job-alert/manual/API bridge, если появится разрешенный доступ. |
| RemoteJobs.com RSS | Не подключать активным | Live-проверка 2026-06-14: RSS доступен, но query-параметр не фильтрует выдачу, а прямых `retoucher/photo editor` карточек в feed не найдено. Найденный `photo editor` встречается внутри `Ad Graphic Designer`, что для автоленты будет шумом. |
| Remote.io design jobs | Не подключать активным | Live-проверка 2026-06-14: страница/RSS доступны, но прямых `retoucher/photo editor` совпадений в выдаче нет. |
| Google News RSS search | Не подключать | Live-проверка 2026-06-14: EN-запросы `"photo retoucher" job OR freelance when:7d` и `"retoucher needed" OR "photo retouching" "looking for" when:7d` вернули пустую RSS-ленту без карточек; RU-запрос с `ретушер нужен` отдал `400`. Кроме того, в RSS явно указано ограничение на personal feed reader / non-commercial use, поэтому как no-key discovery слой для бота не подходит. |
| The Muse public jobs API | Не подключать | Live-проверка 2026-06-14: `/api/public/jobs?keyword=photo%20retoucher` отвечает `200` и возвращает `publication_date`, но keyword-параметр сейчас дает общий поток на сотни тысяч вакансий (`Licensed Practical Nurse`, `Financial Solutions Advisor`, Registered Nurse). Без надежного серверного поиска источник станет шумным и дорогим для фильтрации. |
| FashionWorkie | Подключен | Live-проверка 2026-06-17: публичная выдача и detail pages отвечают `200`; коннектор импортирует только прямые Retoucher роли с `article:published_time`, UK/fashion фокусом и strict-фильтром против photographer/graphic/video шума. |
| CreativePool / The Dots / Wellfound / Startup.jobs | Не подключать из текущей среды | Live-проверка 2026-06-13: CreativePool/Wellfound/Startup.jobs закрыты Cloudflare/JS checks, The Dots не дал стабильный fetch. Использовать только job-alert/manual/API bridge, если появится разрешенный доступ. |
| Remotive occupation pages | Подключен | API `search` шумит, поэтому используем публичный `window.__INITIAL_SEARCH_RESULTS__` на страницах профессий. |
| Virtual Vocations RSS | Подключен | RSS дает прямые photo retoucher/editor карточки; дату публикации достаем из JobPosting на странице вакансии. |
| We Work Remotely Design RSS | Подключен | Live-проверка 2026-06-13: публичный RSS доступен, но текущие Design Jobs не содержат прямых retouch/photo-editor ролей; подключен как строгий мониторинг будущих совпадений. |
| NoDesk Design RSS | Подключен | Live-проверка 2026-06-14: публичный RSS `https://nodesk.co/remote-jobs/design/index.xml` доступен, содержит `pubDate`, `guid` и прямые ссылки; текущая выдача широкая (`Designer`, `Creative Director`, `Product Designer`), поэтому коннектор импортирует только прямые `retoucher/photo editor` роли с post-production сигналами и отсекает brand/product/UX/graphic/video/editorial шум. |
| RemoteOK `remote-photoshop-jobs.json` | Подключен | JSON feed доступен; фильтр жесткий, чтобы не тащить все Photoshop-дизайн вакансии. |
| RemoteRocketship latest remote jobs | Подключен | Live-проверка 2026-06-14: публичная главная страница содержит `__NEXT_DATA__` с 20 свежими remote job cards и датами `created_at`; поисковые URL отдают 403, поэтому используем только latest feed с жестким локальным фильтром retoucher/photo editor. |
| JobDataAPI photo jobs | Подключен | Live-проверка 2026-06-14: публичный limited API без ключа отдает remote `Photo Retoucher`, `Retoucher` и `Photo Editor` вакансии с полем `published` и `application_url`; примеры в выдаче: `Digital Imaging Specialist/Photo Retoucher - Contract` от Ruggable (`2026-06-08`), `Senior Photo Retoucher` от Shinola (`2026-06-06`), `Photo Editor` от Postmedia (`2026-06-08`). Коннектор использует `has_remote=true`, строгий title/body-фильтр и низкочастотный cooldown. Без `JOBDATA_API_KEY` включен только один узкий `retoucher`-запрос, чтобы не выбивать anonymous-лимит; с ключом добавляются расширенные `photo retoucher`/`photo editor`/`digital retoucher` запросы. |
| Freelancehunt `obrabotka-foto` | Заблокировано из текущей среды | По live-проверке страница отдала `403`; не считать надежным автоматическим источником до отдельной стратегии доступа. |
| HH retoucher vacancies | Подключен через публичную выдачу | Live-проверка 2026-06-17: официальный `https://api.hh.ru/vacancies?...` по `ретушер` и `photo retoucher` вернул `403 forbidden`, но публичная `https://hh.ru/search/vacancy?text=ретушер` отдает `200` и embedded `vacancies` JSON с `publicationTime`, URL, компанией и зарплатой. Коннектор использует title-запросы, строгий фильтр ретуши и не зависит от API-ключа. |
| Zarplata.ru retoucher jobs | Подключен через публичную выдачу | Live-проверка 2026-06-17: `https://zarplata.ru/search/vacancy?text=ретушер` отдает `200`, HH-подобную структуру `vacancies` и свежие ретушерские карточки. Коннектор использует тот же parser/filter слой, но отдельный sourceId для аналитики качества. |
| Trudvsem retouch jobs | Подключен | Live-проверка 2026-06-16: официальный JSON API по `ретушь` вернул `200` и 18 вакансий; среди них есть свежие вакансии с `ретушь`, `реставрация фотографий`, `обработка и ретушь изображений`. Коннектор использует только прямые retouch/photo-processing сигналы и дату `creation-date`. |
| Rabota.ru retoucher jobs | Подключен | Live-проверка 2026-06-16: публичная выдача Rabota.ru по `ретушер` вернула `200`, внутри есть `application/ld+json` `JobPosting` с `datePosted`, URL и зарплатой. Импортируются только свежие вакансии с прямой ретушью/обработкой фото. |
| Careerist.ru retoucher jobs | Подключен | Live-проверка 2026-06-17: `https://careerist.ru/search/?category=vacancy&text=ретушер` редиректит на `/jobs-retusher/`, отдает `200`, title сообщает 32 открытые вакансии, карточки содержат `vacancyLink`, ID, дату вроде `06 Июня`, город, зарплату и описание. |
| Rabota1000 retoucher jobs | Подключен | Live-проверка 2026-06-17: `https://rabota1000.ru/russia/retusher?sort=date` отдает `200`, фильтр показывает 17 вакансий `Ретушер`, карточки содержат `/vacancy/<id>`, дату вроде `25 мая 2026 г.`, зарплату, компанию и город. |
| GorodRabot retoucher jobs | Подключен | Live-проверка 2026-06-16: публичная выдача по `ретушер` вернула `200`, 158 вакансий и JSON-LD `itemListElement`; карточки содержат относительные даты вроде `день назад`. Это агрегатор HH/Avito/Rabota/Trudvsem, поэтому включен строгий фильтр по прямым retouch/photo-processing сигналам. |
| Upwork Photo Retouching / Photo Editing | Подключен feed-слой | `upwork-photo-jobs` читает `UPWORK_FEED_URLS` в RSS/Atom/JSON формате. Прямой GraphQL API добавлять только после approved API key. |
| Fiverr Briefs / Photo Editing | Подключен feed-слой | `fiverr-photo-briefs` читает `FIVERR_BRIEFS_FEED_URLS`. Нужен аккаунтный Briefs/email/automation bridge, потому что публичной ленты заявок нет. |
| Brave Search API | Подключен, ждет ключ | `brave-search-retouch-jobs` ищет свежие публичные страницы через официальный Brave Search API по retouch/photo-editing запросам. Нужен `BRAVE_SEARCH_API_KEY`; это search/discovery слой, не доступ к личным кабинетам Upwork/Fiverr. |
| Firecrawl Search API | Подключен, ждет ключ | `firecrawl-search-retouch-jobs` ищет свежие публичные страницы через официальный Firecrawl Search API. В автопост попадают только результаты с известной датой публикации; web-результаты без даты отбрасываются. |
| EntertainmentCareers | Не подключать без разрешения | Есть свежие photo retoucher/editor вакансии, но страница прямо запрещает агрегировать/копировать контент без письменного разрешения. |
| Guru Photo/Image Restoration & Editing | Подключен | Live-проверка 2026-06-13: публичные skill/subcategory страницы `/d/jobs/c/design-art/sc/photo-image-restoration-editing/`, `/skill/photo-retouching/`, `/skill/object-removal/`, `/skill/ghost-mannequin/` доступны и дают свежую заявку `Image Background Removal`, опубликованную `18 hrs ago`. Broad `background-design` не подключен из-за motion/AI/storyboard шума. |
| Indeed, LinkedIn, ZipRecruiter | Job alerts / ручной импорт / партнерский API | Подходят для вакансий ретушеров, но не для прямого парсинга публичных страниц. |
| Jooble API | Backlog с API-ключом | Агрегатор вакансий; подключать только через официальный ключ и фильтры `photo retoucher`, `photo editor`, `ретушер`. |
| Jobicy / Working Nomads / We Work Remotely / Fashion Workie | Подключено | Jobicy и WorkingNomads подключены строгими низкочастотными API-коннекторами; We Work Remotely подключен через публичный RSS; Fashion Workie подключен через публичный listing/detail HTML. Все четыре источника импортируют только прямые retoucher/photo-editor совпадения. |

Критерий свежести для новых Telegram-источников: подключать в автоматическую ленту только каналы, где в публичной выдаче есть свежие прямые заявки на ретушь/обработку фото, а не просто общие вакансии дизайнера, AI-визуала или посты про обучение.

## Иностранные источники без Upwork

Цель этого блока: найти EN-площадки, где русскоязычный ретушер может хотя бы легально попробовать откликаться и договориться о выводе через доступный ему способ оплаты. Не подключаем площадки, которые прямо ограничили российских пользователей.

Часть источников из этого блока уже подключена в автосбор как тестовый EN-слой. Перед тем как рекомендовать их ученикам как рабочий канал продаж, все равно нужно проверить регистрацию, правила отклика и payout на реальном аккаунте.

Подходят не только marketplace-площадки с внутренним payout, но и direct-lead источники, где ретушер может переписываться с клиентом напрямую и принимать оплату через доступный ему внешний способ. Для marketplaces с escrow/комиссией отдельно проверяем правила: если площадка запрещает увод оплаты с платформы, не строим продукт на обходе этих правил.

| Источник | Приоритет | Почему интересен | Ограничение перед автосбором |
| --- | --- | --- | --- |
| PeoplePerHour `video-photography/image-editing` | 1 | Подключен как EN-источник на проверку. Есть свежие image editing/photo editor/retoucher проекты; выплаты у PPH идут через PayPal, Payoneer или bank account. | Проверить регистрацию и payout на реальном аккаунте; публичная страница может защищаться anti-bot. |
| Truelancer `photo-image-editing` | 1 | Подключен как EN-источник на проверку. Live-страница показывает свежие photo editing/photo retouching jobs, включая проекты за последние дни/часы; в fee-разделе указаны PayPal, Payoneer и bank transfer. | Проверить, принимает ли площадка российский профиль/документы и какой payout реально доступен. |
| Twine Photoshop Editor / Image Editor jobs | 1 | Подключен как EN-источник на проверку. Есть свежие remote photo retouching/photo editor briefs и SSR-данные со статусами. | Часть откликов упирается в лимиты/free account или Twine Pro; payment зависит от механики Twine/клиента. |
| Himalayas photo editing / retoucher search | 1 | Подключен через официальный public search API; дает photo editor/retoucher вакансии и контрактные remote-роли. | Фильтр режет Graphic Designer, Video/Photo Editor, Multimedia, Visual Content, volunteer/unpaid и talent pool роли; это job board, не разовые заявки, поэтому проверять ограничения по стране в каждой карточке. |
| Hubstaff Talent photo jobs | 1 | Подключен как бесплатный global remote слой без комиссии Hubstaff Talent; по карточкам можно выходить на клиента/компанию и договариваться напрямую. | Поток шумный, поэтому фильтр оставляет только прямые Photo Editor/Retoucher роли; способ оплаты и правила общения проверять по конкретному клиенту. |
| Dribbble Jobs photo/retoucher search | 2 | Подключен как creative job-board слой: если на Dribbble появляется прямой Photo Retoucher/Photo Editor/Image Editor, бот ее поймает вместе с датой публикации. | Текущий поток по Photoshop сильно дизайнерский; нельзя расширять фильтр до `Graphic Designer/Artist`, иначе лента снова зашумится. |
| Built In remote jobs | 2 | Подключен как no-key EN job-board слой с датированными карточками; полезен для будущих прямых remote photo retoucher/editor ролей. | Текущая свежая карточка по `photo editor` смешана с video/motion и отсекается. Не расширять фильтр до Video & Photo Editor, Creative Producer, Motion, Graphic Designer. |
| PowerToFly jobs search | 2 | Подключен как no-key EN job-board слой с публичным API и датами публикации. | Текущая выдача по photo retoucher широкая и шумная; не расширять фильтр до Photographer, Art Director, Motion/Video Editor, Accounting/Legal Editor. |
| DesignCrowd Photoshop/open jobs | 2 | Подключен как строгий marketplace-слой для будущих прямых Photoshop/photo retouch/photo editing проектов. | На 2026-06-14 свежих открытых ретушных заявок не видно; не расширять до logo/graphic/banner, иначе источник станет мусорным. |
| Reed.co.uk retoucher jobs | 2 | Подключен как строгий UK job-board слой для remote/hybrid retoucher/photo-editor ролей. | На 2026-06-14 выдача по photo retoucher шумная; не расширять до Photographer/Artworker/Optical Assistant/Video Editor. |
| SkipTheDrive photo jobs | 2 | Подключен как no-key EN remote job-board слой с датированными публичными карточками. | Текущая выдача шумит Photographer/Photo Editor, Adobe Specialist/AI Trainer и editorial editor ролями; не расширять фильтр без ручной проверки, иначе источник станет мусорным. |
| Fashion Workie retoucher search | 2 | Подключен как UK fashion job-board слой; прямые in-house/ecommerce retoucher роли импортируются с датой публикации и ссылкой apply. | Это вакансии, не marketplace; нужно проверять страну, work authorization и возможность remote/relocation по конкретной карточке. |
| Coroflot Design Jobs retoucher search | 2 | Подключен как creative job-board слой с публичными detail pages; если появляется прямая Retoucher/Photo Editor роль с digital imaging/photo retouching описанием, бот ее поймает. | Это вакансии, не marketplace; нужно проверять страну, work authorization и возможность удаленного/контрактного отклика в каждой карточке. |
| Jobicy remote design/multimedia API | 2 | Подключен как низкочастотный слой для remote photo retoucher/photo editor ролей, если они появляются в API. | Jobicy просит явно кредитовать источник, вести пользователей на Jobicy и не делать частые запросы; это не быстрый marketplace. |
| Arbeitnow public job board API | 2 | Подключен как дополнительный EN/EU job-board слой для photo retoucher/photo editor вакансий. | Общая выдача шумная и часто не remote; фильтр строгий, поток может быть нулевым. |
| WorkingNomads public jobs API | 2 | Подключен как дополнительный EN remote job-board слой по прямым photo retoucher/photo editor ролям. | Live-проверка 2026-06-13 дала 0 прямых retouch/photo-editing совпадений в текущей выдаче; источник нужен для мониторинга будущих ролей, а не как гарантированный поток. |
| Adzuna Jobs API | 2 | Подключен как configurable API-источник для EN-вакансий photo retoucher/editor. | Нужны `ADZUNA_APP_ID` и `ADZUNA_APP_KEY`; без них источник честно отображается как `waiting`. |
| Jooble REST API | 2 | Подключен как configurable API-источник для EN-вакансий photo retoucher/editor. | Нужен `JOOBLE_API_KEY`; без него источник честно отображается как `waiting`. |
| SuperJob API | 2 | Подключен как configurable API-источник для RU-вакансий ретушера/обработки фото. | Нужен `SUPERJOB_API_APP_ID`; без него источник честно отображается как `waiting`. |
| Behance Jobs photo retoucher/editor | 2 | Подключен как EN job-board слой с прямыми detail pages и `Date Posted`. | Это вакансии, не быстрые разовые заявки; текущая live-выдача стараше 72 часов, поэтому не спамим автопостом. |
| SimplyHired remote photo jobs | 1 | Подключен как публичный EN job-board слой. Live-проверка нашла свежую remote-вакансию `Remote Wedding Photo Editor / Lightroom Editor` от `2026-06-08`; бот автоотправил ее после импорта. | Это job board, не marketplace; отклик и доступность страны нужно проверять в каждой карточке. Видео/mixed photo-video роли отсекаются. |
| Talent.com photo jobs | 2 | Подключен как EN job-board агрегатор; live-проверка 2026-06-13 нашла 4 прямые retoucher-роли с известной датой. | Это вакансии, не marketplace; текущие карточки старше 72 часов, а часть результатов Talent.com сильно устаревшая, поэтому фильтр режет stale/noisy выдачу. |
| Mediabistro photo jobs | 2 | Подключен как EN job-board слой; live-проверка 2026-06-13 нашла 16 прямых retoucher/photo editor-retoucher ролей с датами `3-27 days ago`. | Это вакансии, не marketplace; нужно проверять страну, work authorization и возможность удаленного отклика в каждой карточке. |
| Artisan Talent photo jobs | 2 | Подключен как EN staffing/job-board слой через Bullhorn public-rest; если появится прямая `Photo Retoucher/Retoucher/Photo Editor/Image Editor` роль, бот ее поймает по `dateLastPublished`. | Часто это U.S. staffing: проверять страну, work authorization и возможность удаленного/контрактного отклика. Текущие broad `photo/photoshop` результаты шумные и отсекаются. |
| Robert Half photo jobs | 2 | Подключен как EN staffing/job-board слой; live-проверка нашла `Product Photo Retoucher` от `2026-05-29`. | Часто требует legal work authorization for U.S. job openings; показывать как зарубежный источник с обязательной проверкой правил отклика. |
| Careerjet photo/digital retoucher jobs | 2 | Подключен как EN job-board агрегатор с прямыми ролями ретушера. | Это вакансии, не marketplace; отклик, страну, work authorization и способ оплаты нужно проверять в каждой карточке. |
| Workana Photo Editing | 1 | Подключен как marketplace-источник с публичной выдачей и свежими датами. | Проверить регистрацию, комиссии и payout на реальном аккаунте. |
| Useme photo retouch jobs | 2 | Подключен как EN/PL marketplace-источник: Useme полезен для фрилансеров без своей компании/с международными клиентами, листинг публично показывает активные задания и бюджет. | Detail-страницы дают Cloudflare `403`, точной даты публикации нет. Автопостим только активные карточки с прямой ретушью/фотообработкой и большим остатком дедлайна; `Finished` не импортируем. |
| OnlineJobs.ph photo jobs | 2 | Подключен как EN job-board мониторинг прямых photo retoucher/photo editor ролей с публичными датами публикации. | Площадка позиционируется для Filipino workers; перед откликом обязательно проверить регистрацию, страну профиля, правила общения и payout. Для РФ не продавать как гарантированный канал. |
| If You Could retoucher jobs | 2 | Подключен как EN creative job-board мониторинг прямых retoucher/photo editor ролей с `JobPosting.datePosted` и прямыми apply-инструкциями. | Импортируем только remote-сигналы; on-site роли не идут в автопост, hybrid можно явно включить через `IFYOUCOULD_INCLUDE_HYBRID=true`. |
| Remotive photo retoucher/editor occupation pages | 2 | Подключен как remote job слой; есть зарплата, company, location и Remotive URL. | Это вакансии/контракты, не быстрые заявки; Remotive требует атрибуцию и переход на источник. |
| Virtual Vocations photo RSS | 2 | Подключен как RSS-источник photo retoucher/editor вакансий. | Часть откликов может требовать membership; дату дополнительно берем со страницы вакансии. |
| We Work Remotely photo jobs RSS | 2 | Подключен как строгий мониторинг Design Jobs RSS: импортирует только прямые photo/image retoucher/editor роли с post-production сигналами. | Текущая live-выдача дает 0 совпадений; нельзя расширять до всех design/editor ролей, иначе будет UX/graphic/editorial шум. |
| RemoteOK Photoshop/photo JSON | 2 | Подключен с жестким фильтром, чтобы ловить retouch/photo editor, когда такие появляются в feed. | Сейчас может давать 0 или мало лидов; нельзя расширять фильтр до всего Photoshop, иначе будет много дизайна/видео. |
| Freelancer.com public projects API | 2 | Подключен как `freelancer-projects` с abroad-only пометкой в боте. | Не считать рабочим каналом для резидентов РФ; нужен пользователь за границей или разрешенный профиль. |
| Guru Photo/Image Restoration & Editing | 2 | Подключен как `guru-photo-retouch-jobs`: свежие EN-проекты из узких Guru skill pages, live-проверка 2026-06-13 нашла `Image Background Removal`, `18 hrs ago`. | Проверить регистрацию, SafePay, доступные страны и payout на реальном аккаунте; не расширять до broad design/background pages из-за шума. |
| EntertainmentCareers photo retouch jobs | 2 | Подключен как `entertainmentcareers-photo-retouch`: прямые entertainment/music роли `Photo Retoucher` и только те `Photo Editor`, где detail подтверждает retouch/post-production/Photoshop. | Live-проверка 2026-06-13 нашла `Photo Retoucher` от `2026-05-25`; это job-board, не быстрый marketplace, поэтому проверять страну, work authorization и возможность remote/contract в каждой карточке. |
| Upwork configured feed | 2 | Подключен как `upwork-photo-jobs`: можно принимать RSS/Atom/JSON из approved API, job-alert сервиса или своего webhook. | Без `UPWORK_FEED_URLS` источник пустой; для РФ не рекомендовать, показывать только с abroad-only пометкой. |
| Fiverr Briefs configured feed | 2 | Подключен как `fiverr-photo-briefs`: можно принимать RSS/Atom/JSON из Briefs/email/automation bridge. | Без `FIVERR_BRIEFS_FEED_URLS` источник пустой; Briefs завязаны на аккаунт продавца и страну профиля. |
| Email/job alert ingest | 2 | Подключен как `email-alert-ingest`: Make/Zapier/Mailgun/SendGrid/email-parser может присылать письма job alerts в `POST /admin/ingest/email`. | Дата берется из `date`, потом `receivedAt`, потом из времени ingest. По умолчанию свежие alerts без даты тоже могут уйти в автопост; для архивов есть `EMAIL_INGEST_MISSING_DATE_IS_FRESH=false`. |
| External webhook ingest | 1 | Подключен как `external-webhook-ingest`: Make/Zapier/свой scraper/email-parser может отправлять заявки в `POST /admin/ingest/leads`. | Это самый быстрый слой: после ingest заявка проверяется send-only контуром примерно раз в 5 секунд. Без даты публикации используется `receivedAt` или время ingest, если `WEBHOOK_INGEST_MISSING_DATE_IS_FRESH=true`. |
| Manual/social import | 2 | Подключен как `manual-social-import`: ручной или полуавтоматический отбор из соцсетей через `POST /admin/import`. | Нужен для источников, где нельзя безопасно парсить напрямую; после импорта заявка проходит тот же score-фильтр и автопост. |
| Custom retouch feeds | 2 | Подключен как `custom-retouch-feeds`: можно добавлять RSS/Atom/JSON job-alert ленты и direct-lead bridges без отдельного коннектора. | Сам feed должен быть получен легально; если источник требует аккаунт/личный кабинет, используем только разрешенный automation bridge или email-parser. |
| Reddit `r/PhotoshopRequest`, `r/forhire`, профильные сабреддиты фотографов | 2 | Можно находить прямые EN-заявки и договариваться об оплате напрямую. | Высокий шум, конкурсы, низкие бюджеты, риск AI-ответов; нужен отдельный EN-фильтр и правила качества. |
| Discord/Facebook/Telegram communities фотографов, ecommerce sellers, real estate photo editors | 2 | Direct-lead слой: личная переписка и внешний способ оплаты. | Нужен ручной список сообществ и правила доступа; автоматизация только если контент публичный и это не личные сообщения без разрешения. |
| Dribbble, LinkedIn, Indeed, ZipRecruiter | 3 | Могут давать ретушные вакансии и прямые контакты студий/брендов. | Лучше как manual/job-alert слой; прямой парсинг публичных страниц рискованный и часто шумный. |
| Jora | Не подключать напрямую сейчас | Live-проверка 2026-06-14: `jora.com/Photo-Retoucher-jobs` и `jora.com/jobs?q=photo+retoucher` возвращают 404/nginx. | Можно вернуться только через валидный локальный домен или job-alert/feed bridge. |
| JobisJob | Не подключать напрямую сейчас | Live-проверка 2026-06-14: `jobisjob.com/photo+retoucher/jobs` возвращает CloudFront/S3 `AccessDenied`. | Использовать только если появится стабильный публичный feed/API. |
| Fiverr native public scrape | Не использовать | Публичной надежной ленты Briefs нет; прямой парсинг аккаунтного кабинета не делаем. | Использовать только feed/webhook/email bridge с разрешенным аккаунтом. |
| Upwork native public scrape | Не использовать | Публичный скрейпинг поиска вместо approved API/разрешенного feed нестабилен и рискован для продукта. | Использовать только approved API или job-alert bridge. |

PayPal нельзя считать рабочим дефолтом для человека, физически находящегося в РФ: сервисы PayPal в России приостановлены. Для каждого иностранного источника отдельно проверяем не только наличие заявок, но и реальный payout path: Payoneer, bank transfer, PayPal на разрешенный аккаунт, либо прямой договор с клиентом через доступный платежный способ.

## Правило подключения источника

Перед подключением каждого источника фиксируем:

- как получаем доступ;
- что можно сохранять;
- можно ли показывать ученикам текст заявки и ссылку;
- лимиты API;
- как часто обновлять;
- как обрабатывать жалобы или удаленные заявки.

## Нельзя делать в MVP

- Массово обходить авторизацию.
- Собирать закрытые личные сообщения без явного доступа.
- Хранить секреты в коде.
- Выводить ученикам персональные данные сверх того, что опубликовано в источнике.
- Обещать ученикам гарантированный поток клиентов без реальной статистики.
