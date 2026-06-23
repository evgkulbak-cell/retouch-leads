# Telegram-first архитектура

## Решение

Основной интерфейс для учеников - Telegram-бот. Закрытый канал можно добавить как push-ленту, но доступ к ссылкам и действиям должен проверять бот.

## Что уже реализовано

- `apps/bot` - отдельный workspace.
- `npm run bot:send-test` - разовая проверка отправки свежих топ-заявок по тем же score/age/status фильтрам, что и `/latest`. При `BOT_DRY_RUN=true` печатает dry-run в консоль, при `BOT_DRY_RUN=false` реально отправляет в `TELEGRAM_TARGET_CHAT_ID` или первый ID из `TELEGRAM_ALLOWED_USER_IDS`.
- `npm run bot:smoke-test` - безопасная проверка Telegram-доставки только в `TELEGRAM_FEEDBACK_DESTINATION_IDS`. Не создает заявку, не меняет `announcedAt` и не отправляет тест ретушерам.
- `npm run bot:stack` - foreground-режим: поднимает API, ждет `/health`, запускает Telegram-бота и держит оба процесса с автоперезапуском.
- `npm run bot:start` - основной фоновый запуск рабочего контура. Пишет pid в `data/bot-stack.pid`, логи в `logs/bot-stack.log`.
- `npm run bot:status` - проверка, жив ли stack, доступен ли API, и хвост логов.
- `data/bot-runtime.json` - runtime-манифест, который бот пишет при старте live-кода. `bot:status`, `pilot:readiness` и `production:readiness` используют его, чтобы видеть, не может ли запущенный бот быть старее live-файлов `apps/bot/src`, и чтобы сверить фактический `PRODUCTION_RUNTIME_MODE`. Тесты и CLI-скрипты из `apps/bot/src/scripts` не считаются причиной `maybe_stale`.
- `npm run bot:stop` - остановка фонового stack.
- `npm run bot:restart` - штатный рестарт фонового stack. Если текущая среда не может отправить сигнал старому процессу, команда завершится с ошибкой и напишет `restart is blocked`, чтобы не создавать ложное ощущение, что бот уже подхватил новый код.
- `npm run bot:launch-agent:write` - генерирует LaunchAgent plist внутри проекта для автозапуска стека после логина. Команда не устанавливает plist в macOS и не вызывает `launchctl`.
- `npm run bot:launch-agent:check` - проверяет, что project-local plist существует и совпадает с текущим шаблоном. Не читает `~/Library/LaunchAgents` и не устанавливает системный автозапуск.
- `npm run sources:setup` - CLI-checklist waiting-источников: какие ключи/feed URL нужны для Brave, Firecrawl, Upwork/Fiverr/custom feeds, Threads, Adzuna и Jooble. Работает через API `/sources`, поэтому доступен даже до рестарта Telegram-бота. Точечно: `npm run sources:setup -- --source brave` или `--source firecrawl`.
- `npm run sources:configure -- --source brave` - безопасная запись ключей/feed URL в локальный `.env` без вывода значений в консоль. Поддерживает `brave`, `firecrawl`, `upwork`, `fiverr`, `custom`, `adzuna`, `jooble`, `threads`, `all`.
- `npm run sources:configure -- --source all --dry-run` - показывает, какие внешние ключи/feed URL уже заданы, а какие еще `missing`, без вывода секретов.
- `npm run sources:configure -- --source brave --set BRAVE_SEARCH_API_KEY` - берет значение из одноименной переменной текущего shell и записывает в `.env`, не печатая ключ. Также можно передать `--set NAME=value`, если командная история для этого безопасна.
- `npm run sources:configure -- --source brave --project-env-file .env.local` - записывает значения не в `.env`, а в другой env-файл проекта. Не использовать `--env-file`, этот флаг перехватывает Node.
- `npm run sources:connect-search` - единый интерактивный сценарий подключения Brave + Firecrawl: записывает недостающие ключи через `sources:configure`, проверяет `ready`, запускает `search:validate` и `sources:fat-check`. Можно точечно: `npm run sources:connect-search -- --source brave`.
- `npm run sources:connect-search -- --dry-run` - безопасно показывает setup/config-status для Brave + Firecrawl без запроса ключей и без API collect.
- `npm run sources:fat-check` - агрегированная проверка жирных источников: Brave, Firecrawl, Upwork/Fiverr/custom feeds, Threads, Adzuna, Jooble. Missing-ключи не считаются ошибкой, ready-источники реально собираются и показывают `collected`. Точечно: `npm run sources:fat-check -- --source brave` или `--source firecrawl`.
- `npm run ingest:validate -- --type webhook --file payload.json` - локально проверяет Make/Zapier/custom JSON для `POST /admin/ingest/leads`: нормализация, score, qualified/sendable. Ничего не пишет в API и не отправляет в Telegram.
- `npm run ingest:validate -- --type email --file email-payload.json` - такая же безопасная проверка email-parser/job-alert payload для `POST /admin/ingest/email`.
- `npm run feedback:summary -- --production` - отчет качества для production: сколько оценок, good/negative, сколько источников покрыто feedback, какие источники стоит отключить и какие уже доставленные заявки еще ждут оценки.
- `npm run leads:compact` - dry-run пересборки базы лидов: пересчитывает dedupe/score на временной копии и показывает, сколько старых дублей схлопнется. `npm run leads:compact -- --apply` запускайте только при остановленном боте.
- `/start` - проверка доступа.
- `/id` - пользователь получает свой Telegram ID для whitelist.
- `/latest` - сбор источников и отправка свежих топ-заявок по тем же score/age/status фильтрам, что и ручная проверка.
- `/latest 10` - то же самое, но до 10 заявок; максимум 20.
- `/admin_latest` или `/pilot_preview` - админский preview свежих qualified заявок только в `TELEGRAM_FEEDBACK_DESTINATION_IDS`; не помечает заявки как `announced` и не отправляет ретушерам.
- `/status` - статус автопостинга: получатель, интервалы, кандидаты к отправке, причины отсечения, ошибки источников.
- `/prod` - строгий чек готовности к дорогой подписке: доставка, независимый runtime, feedback evidence, свежие qualified-заявки, premium exclusions и waiting-источники.
- `/queue` или `/why_silent` - короткая админская диагностика очереди: сколько заявок готово к отправке, сколько уже отправлено, что отсечено по score/дате/status.
- `/sources` - последние проверки активных источников: ok/error/never, сколько собрано и сколько новых заявок импортировано.
- `/source_admin` или `/disabled_sources` - админский срез источников: runtime-отключенные, waiting-источники с нужными ключами/feed URL и текущие ошибки. Доступно только `TELEGRAM_FEEDBACK_USER_IDS`.
- `/fat_sources` или `/fat` - короткий админский срез только по жирным источникам: Brave, Firecrawl, Upwork/Fiverr/custom feeds, Threads, Adzuna, Jooble. Показывает ready/waiting/errors и текущий sendable count. Можно смотреть точечно: `/fat_sources brave`, `/fat_sources firecrawl`.
- `/fat_check` - админская ручная проверка жирных источников: запускает только те из них, которые уже `collectable`, затем показывает collected/imported/updated и текущий sendable count. Можно проверять точечно: `/fat_check brave`, `/fat_check firecrawl`, `/fat_check upwork`, `/fat_check custom`.
- `/setup_sources` или `/waiting_sources` - админский checklist для источников, которые уже подключены в продукте, но ждут ключи/feed URL: Brave, Firecrawl, Upwork/Fiverr/custom feeds, Threads, Adzuna, Jooble, SuperJob. Можно смотреть точечно: `/setup_sources brave`, `/setup_sources firecrawl`, `/setup_sources upwork`, `/setup_sources custom`, `/setup_sources superjob`.
- `/feedback` - админская сводка оценок качества: good/negative, источники, кандидаты на отключение и размер очереди без оценки.
- `/feedback_queue` или `/review_queue` - админская очередь доставленных заявок без feedback. Отправляет карточки с кнопками `Ок`, `Не ретушь`, `Съемка`, `Дизайн`, `Старое`, `Спам`; не помечает заявки как новые отправки и не шлет их ретушерам.

CLI-проверка перед пилотом:

```bash
npm run pilot:readiness
npm run pilot:readiness -- --strict
npm run pilot:check
npm run runtime:portable-check
npm run deploy:preflight:container
npm run production:readiness
```

`pilot:readiness` не выводит секреты. Она проверяет API, процесс бота, portable runtime artifacts для Docker/systemd, runtime-манифест бота, реальную Telegram-доставку, изоляцию feedback-кнопок по destinations, waiting-источники Brave/Firecrawl/feed/API и причину, почему автопостинг сейчас может не отправлять новые заявки. На macOS дополнительно проверяется project-local LaunchAgent plist; на Linux/VPS этот чек пропускается.

`pilot:check` - полный локальный gate перед рестартом или тестовым запуском: `typecheck`, тесты, аудит источников, sample-проверка webhook/email ingest, проверка portable runtime artifacts и строгий readiness. Project-local LaunchAgent проверяется только на macOS, чтобы Linux/VPS запуск не зависел от Mac.

`production:readiness` - отдельный gate для дорогой подписки. Он может быть красным, даже когда `pilot:check` зеленый: проверяет подтвержденный независимый runtime (`PRODUCTION_RUNTIME_MODE=vps|container|mac-launchagent-installed`), сверяет этот режим с `data/bot-runtime.json`, проверяет premium exclusion list, RU source layer, хотя бы один готовый expansion source и минимальный объем feedback evidence. Для `container` manifest должен подтверждать `containerDetected=true`. Webhook/email ingest считается expansion source только при `INGEST_WEBHOOK_TOKEN` и `PRODUCTION_EVENT_INGEST_READY=true`.

Feedback-порог для дорогой подписки по умолчанию: `PRODUCTION_MIN_FEEDBACK_EVENTS=20`, `PRODUCTION_MIN_FEEDBACK_SOURCES=3`, `PRODUCTION_MIN_FEEDBACK_GOOD_RATE=0.5`. Пока событий меньше минимума, source coverage показывается как ранний сигнал, но не подменяет реальную обратную связь.

Чтобы быстро набрать evidence для production-gate:

```bash
npm run feedback:summary -- --production --review-limit 20
```

В боте админ нажимает `/feedback_queue 20` и оценивает доставленные заявки кнопками. Эти оценки используются `production:readiness` и `/feedback`.

Для включения Brave/Firecrawl порядок такой:

```bash
npm run sources:connect-search -- --dry-run
npm run sources:connect-search
```

Точечно:

```bash
npm run sources:connect-search -- --source brave
npm run sources:connect-search -- --source firecrawl
```

Ручной порядок, если нужно выполнить шаги отдельно:

```bash
npm run sources:configure -- --source all --dry-run
npm run sources:configure -- --source brave
npm run search:validate -- --source brave
npm run sources:configure -- --source firecrawl
npm run search:validate -- --source firecrawl
npm run sources:fat-check -- --source brave
npm run sources:fat-check -- --source firecrawl
```

Кодовые коннекторы Brave/Firecrawl уже подключены к автопостингу. Без `BRAVE_SEARCH_API_KEY` и `FIRECRAWL_API_KEY` они честно остаются в `waiting` и ничего не собирают.

Чтобы ключи не сжигались частым market-loop, search-коннекторы имеют отдельный cooldown: `BRAVE_SEARCH_MIN_INTERVAL_MINUTES=360` и `FIRECRAWL_SEARCH_MIN_INTERVAL_MINUTES=360` по умолчанию. При 13 запросах это примерно 52 Brave request/day и 104 Firecrawl credits/day. Для самого дешевого пилота сначала включайте только Brave, а Firecrawl держите waiting до явной необходимости второго поискового слоя.

Ключи и feed URL жирных источников читаются API через project env reload: после записи в `.env` источник должен стать `ready/collectable` в `/fat_sources`, `/source_admin` и `npm run sources:fat-check -- --source brave` без рестарта бота. `CUSTOM_RETOUCH_FEED_URLS`, `UPWORK_FEED_URLS` и `FIVERR_BRIEFS_FEED_URLS` принимают HTTPS, `file://` внутри проекта и project-relative пути вроде `data/custom-retouch-feed.json`. Автопостинг заново проверяет `collectable` через `/sources` на каждом market-цикле, поэтому ready-источник попадает в регулярный сбор без рестарта. Рестарт нужен только для runtime-переменных самого бота: получатели Telegram, интервалы, dry-run, whitelist.

Если ключ уже есть в shell-переменной, можно без интерактива:

```bash
npm run sources:configure -- --source brave --set BRAVE_SEARCH_API_KEY
npm run sources:configure -- --source firecrawl --set FIRECRAWL_API_KEY
npm run sources:fat-check
```

Для проверки только конфигурации без сетевого collect:

```bash
npm run sources:fat-check -- --config-only
```

`pilot:preview` - локальный просмотр свежих qualified заявок без отправки в Telegram, без reservation и без изменения `announcedAt`. Полезно, когда `sendable=0`, но нужно проверить качество уже собранной базы до рестарта бота:

```bash
npm run pilot:preview
npm run pilot:preview -- --limit 50
npm run pilot:preview -- --details
npm run pilot:preview -- --source telegram-public-watchlist
npm run pilot:preview -- --include-demo
npm run pilot:preview -- --json
```

`bot:smoke-test` нужен перед пилотом и после правок доставки, когда нельзя слать тестовую заявку ретушерам:

```bash
npm run bot:smoke-test
```

Команда отправляет одно служебное сообщение только в feedback/admin destinations и пишет в консоль маскированный destination + `messageId`.
- Inline-кнопки:
  - `Открыть заказ`
  - `Забрал` - помечает заявку как `claimed` и отправляет ссылку в личку пользователю.
  - `Не подходит` - помечает заявку как `rejected`; в личке также удаляет сообщение из ленты.
  - `Скрыть` - убирает сообщение из личной ленты без изменения статуса заявки.
  - автопостинг новых заявок по расписанию с защитой от повторов

## Переменные окружения

```bash
API_URL=http://localhost:4310
LEAD_STORE_FILE=data/leads.json
SOURCE_RUN_STORE_FILE=data/source-runs.json
COLLECT_CONCURRENCY=6
BOT_DRY_RUN=true
BOT_COLLECT_ON_LATEST=true
BOT_AUTO_POST_ENABLED=false
BOT_AUTO_POST_COLLECT=true
BOT_AUTO_POST_INTERVAL_SECONDS=300
BOT_AUTO_POST_FAST_INTERVAL_SECONDS=30
BOT_AUTO_POST_MARKET_INTERVAL_SECONDS=30
BOT_AUTO_POST_THREADS_INTERVAL_SECONDS=240
BOT_AUTO_POST_SEND_INTERVAL_SECONDS=5
BOT_AUTO_POST_SOURCE_CONCURRENCY=4
BOT_AUTO_POST_FAST_SOURCE_IDS=telegram-public-watchlist
BOT_AUTO_POST_MARKET_SOURCE_IDS=kwork-projects,flru-projects,freelance-ru-projects,freelancejob-posts,weblancer-photo-processing,freelancer-projects,guru-photo-retouch-jobs,entertainmentcareers-photo-retouch,truelancer-photo-editing,peopleperhour-image-editing,twine-photoshop-editors,workana-photo-editing,himalayas-photo-jobs,hubstafftalent-photo-jobs,dribbble-photo-jobs,designcrowd-photoshop-jobs,nodesk-photo-jobs,workable-photo-jobs,fashionunited-photo-jobs,fashionworkie-retouch-jobs,coroflot-retoucher-jobs,jobdataapi-photo-jobs,jobicy-photo-jobs,arbeitnow-photo-jobs,workingnomads-photo-jobs,behance-photo-jobs,builtin-photo-jobs,powertofly-photo-jobs,simplyhired-photo-jobs,talentcom-photo-jobs,mediabistro-photo-jobs,majorplayers-photo-jobs,twentyfour-seven-photo-jobs,artisan-talent-photo-jobs,aquent-photo-jobs,roberthalf-photo-jobs,careerjet-photo-retoucher-jobs,reed-photo-retouch-jobs,skipthedrive-photo-jobs,remotive-photo-jobs,virtualvocations-photo-jobs,weworkremotely-photo-jobs,remoteok-photoshop-jobs,remoterocketship-photo-jobs,free-lance-ua-retouch,kadrof-photo-retouch,remote-job-vacancies,trudvsem-retouch-jobs,hh-vacancies,zarplata-retoucher-jobs,rabota-ru-retoucher-jobs,careerist-retoucher-jobs,avito-retoucher-jobs,rabota1000-retoucher-jobs,gorodrabot-retoucher-jobs,superjob-retoucher-jobs,useme-photo-retouch-jobs,onlinejobsph-photo-jobs,ifyoucould-retoucher-jobs,brave-search-retouch-jobs,firecrawl-search-retouch-jobs,upwork-photo-jobs,fiverr-photo-briefs,custom-retouch-feeds
BOT_AUTO_POST_DYNAMIC_MARKET_SOURCES=true
BOT_AUTO_POST_THREADS_SOURCE_IDS=threads-keyword-search
BOT_AUTO_POST_EXCLUDE_SOURCE_IDS=upwork-photo-jobs,fiverr-photo-briefs,freelancer-projects,guru-photo-retouch-jobs,truelancer-photo-editing,peopleperhour-image-editing,workana-photo-editing,designcrowd-photoshop-jobs,onlinejobsph-photo-jobs
BOT_AUTO_POST_MIN_SCORE=35
BOT_AUTO_POST_LIMIT=0
BOT_AUTO_POST_MAX_AGE_HOURS=72
BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES=false
BOT_SOURCE_HEALTH_ALERTS_ENABLED=true
BOT_SOURCE_HEALTH_INTERVAL_SECONDS=300
BOT_SOURCE_HEALTH_ERROR_THRESHOLD=2
EMAIL_INGEST_MISSING_DATE_IS_FRESH=true
WEBHOOK_INGEST_MISSING_DATE_IS_FRESH=true
BOT_EXPOSE_SOURCE_URLS=false
BOT_INCLUDE_DEMO=false
BOT_ALLOW_UNVERIFIED=false
TELEGRAM_BOT_TOKEN=
TELEGRAM_TARGET_CHAT_ID=
TELEGRAM_ALLOWED_USER_IDS=
TELEGRAM_FEEDBACK_USER_IDS=
TELEGRAM_FEEDBACK_DESTINATION_IDS=
INGEST_WEBHOOK_TOKEN=
UPWORK_FEED_URLS=
UPWORK_FEED_AUTH_HEADER=
FIVERR_BRIEFS_FEED_URLS=
FIVERR_BRIEFS_FEED_AUTH_HEADER=
CUSTOM_RETOUCH_FEED_URLS=
CUSTOM_RETOUCH_FEED_AUTH_HEADER=
```

## Как включить реального бота

1. Создать бота через BotFather.
2. Положить токен в локальный `.env` как `TELEGRAM_BOT_TOKEN`.
3. Запустить рабочий контур: `npm run bot:start`.
4. В Telegram написать боту `/id`.
5. Добавить этот ID в `TELEGRAM_ALLOWED_USER_IDS`.
6. Для админа, который будет оценивать качество заявок, добавить ID в `TELEGRAM_FEEDBACK_USER_IDS`.
7. Перезапустить `npm run bot:restart`.

Ручной режим для отладки:

```bash
npm run dev:api
npm run dev:bot
```

В рабочем режиме лучше использовать `npm run bot:start`, чтобы не держать две отдельные вкладки терминала.

Бот сам загружает `.env` и `.env.local` из корня проекта при старте. Одного `npm run bot:send-test` недостаточно для постоянной рассылки: это разовая команда. Для стабильного приема заявок должен постоянно работать фоновый процесс `npm run bot:start` в локальном пилоте или `npm run bot:stack:prod` под systemd/Docker на VPS.

## Постоянный запуск

`npm run bot:start` держит рабочий контур в фоне и перезапускает API/бот child-процессы, если они упали. Но если Mac перезагрузился, пользователь вышел из сессии или сам stack-процесс был остановлен, нужен системный автозапуск. Для независимого от Mac запуска использовать VPS/systemd или Docker Compose из [PRODUCTION_DEPLOY.md](PRODUCTION_DEPLOY.md); LaunchAgent - только запасной вариант для серверного Mac.

В проекте есть безопасный генератор LaunchAgent-конфига:

```bash
npm run bot:launch-agent:write
```

Он создает `data/ru.retouch-leads.bot.plist` с `RunAtLoad=true` и `KeepAlive=true`, рабочей директорией проекта и логами в `logs/launch-agent.log` / `logs/launch-agent.err.log`. Эта команда только пишет файл внутри проекта: она не копирует его в `~/Library/LaunchAgents` и не вызывает `launchctl`, потому что это уже системное действие.

После установки LaunchAgent на уровне macOS `npm run bot:status` остается основной проверкой: stack должен быть `running=true`, API должен отвечать `API OK`, а в логах должны идти `Telegram auto-post ... tick`.

Если `npm run bot:status` показывает `processAccess=EPERM signalable=false`, это значит, что процесс виден и продолжает работать, но текущая среда Codex/терминала не имеет права его остановить или перезапустить. В таком состоянии автопостинг может быть живым, но изменения в коде применятся только после рестарта из того же пользователя/сессии, который запустил процесс, или после системного перезапуска LaunchAgent.

Для тестового канала:

1. Создать закрытый Telegram-канал.
2. Добавить бота админом.
3. Узнать `chat_id` канала.
4. Записать его в `TELEGRAM_TARGET_CHAT_ID`.
5. Запустить `npm run bot:send-test`.

## Прямая ссылка на заказ

В текущем MVP бот показывает одну кнопку `Открыть заказ`, которая ведет прямо на страницу заказа или вакансии. Это сделано для скорости: ученик видит заявку и сразу переходит туда, где можно откликнуться.

## Что нужно добавить следующим шагом

- Хранение пользователей и подписок в базе.
- Админ-команды: выдать доступ, забрать доступ, срок подписки.
- Персональные фильтры и долговременное хранение скрытых заявок.
- Telegram Mini App на базе текущего web-интерфейса.
- Подключение Telegram watchlist: список каналов/чатов, где есть доступ к чтению.

## Автопостинг заявок

Автопостинг включается через:

```bash
BOT_AUTO_POST_ENABLED=true
BOT_AUTO_POST_INTERVAL_SECONDS=300
BOT_AUTO_POST_FAST_INTERVAL_SECONDS=30
BOT_AUTO_POST_MARKET_INTERVAL_SECONDS=30
BOT_AUTO_POST_THREADS_INTERVAL_SECONDS=240
BOT_AUTO_POST_SEND_INTERVAL_SECONDS=5
BOT_AUTO_POST_SOURCE_CONCURRENCY=4
BOT_AUTO_POST_FAST_SOURCE_IDS=telegram-public-watchlist
BOT_AUTO_POST_MARKET_SOURCE_IDS=kwork-projects,flru-projects,freelance-ru-projects,freelancejob-posts,weblancer-photo-processing,freelancer-projects,guru-photo-retouch-jobs,entertainmentcareers-photo-retouch,truelancer-photo-editing,peopleperhour-image-editing,twine-photoshop-editors,workana-photo-editing,himalayas-photo-jobs,hubstafftalent-photo-jobs,dribbble-photo-jobs,designcrowd-photoshop-jobs,nodesk-photo-jobs,workable-photo-jobs,fashionunited-photo-jobs,fashionworkie-retouch-jobs,coroflot-retoucher-jobs,jobdataapi-photo-jobs,jobicy-photo-jobs,arbeitnow-photo-jobs,workingnomads-photo-jobs,behance-photo-jobs,builtin-photo-jobs,powertofly-photo-jobs,simplyhired-photo-jobs,talentcom-photo-jobs,mediabistro-photo-jobs,majorplayers-photo-jobs,twentyfour-seven-photo-jobs,artisan-talent-photo-jobs,aquent-photo-jobs,roberthalf-photo-jobs,careerjet-photo-retoucher-jobs,reed-photo-retouch-jobs,skipthedrive-photo-jobs,remotive-photo-jobs,virtualvocations-photo-jobs,weworkremotely-photo-jobs,remoteok-photoshop-jobs,remoterocketship-photo-jobs,free-lance-ua-retouch,kadrof-photo-retouch,remote-job-vacancies,trudvsem-retouch-jobs,hh-vacancies,zarplata-retoucher-jobs,rabota-ru-retoucher-jobs,careerist-retoucher-jobs,avito-retoucher-jobs,rabota1000-retoucher-jobs,gorodrabot-retoucher-jobs,superjob-retoucher-jobs,useme-photo-retouch-jobs,onlinejobsph-photo-jobs,ifyoucould-retoucher-jobs,brave-search-retouch-jobs,firecrawl-search-retouch-jobs,upwork-photo-jobs,fiverr-photo-briefs,custom-retouch-feeds
BOT_AUTO_POST_DYNAMIC_MARKET_SOURCES=true
BOT_AUTO_POST_THREADS_SOURCE_IDS=threads-keyword-search
BOT_AUTO_POST_EXCLUDE_SOURCE_IDS=upwork-photo-jobs,fiverr-photo-briefs,freelancer-projects,guru-photo-retouch-jobs,truelancer-photo-editing,peopleperhour-image-editing,workana-photo-editing,designcrowd-photoshop-jobs,onlinejobsph-photo-jobs
BOT_AUTO_POST_MIN_SCORE=35
BOT_AUTO_POST_LIMIT=0
BOT_AUTO_POST_MAX_AGE_HOURS=72
BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES=false
BOT_SOURCE_HEALTH_ALERTS_ENABLED=true
BOT_SOURCE_HEALTH_INTERVAL_SECONDS=300
```

Если `TELEGRAM_TARGET_CHAT_ID` не задан, бот отправляет объявления в личку пользователям из `TELEGRAM_ALLOWED_USER_IDS`. После успешной отправки во все настроенные Telegram-направления заявка помечается как опубликованная, чтобы не повторяться при следующем цикле. Если часть получателей временно недоступна, бот повторяет доставку только для оставшихся направлений.

`TELEGRAM_FEEDBACK_USER_IDS` включает закрытые админские кнопки оценки качества лида: `Ок`, `Не ретушь`, `Съемка`, `Дизайн`, `Старое`, `Спам`. Если переменная пустая, бот берет первый ID из `TELEGRAM_ALLOWED_USER_IDS`, чтобы пилот можно было запустить без отдельной настройки. `TELEGRAM_FEEDBACK_DESTINATION_IDS` задает, в какие чаты отправлять сообщения с этими кнопками; по умолчанию это те же ID из `TELEGRAM_FEEDBACK_USER_IDS`. Если ретушеры получают заявки отдельными личными сообщениями и их ID не включены в feedback destination, они эти кнопки не видят.

`npm run bot:status` и `npm run pilot:readiness` показывают `telegramFeedbackIsolation` / `Feedback controls` с `deliveryOverlap`. Для пилота с ретушерами нормальное состояние - `separate_admin_destination` или `admin_subset_of_delivery_destinations`, где overlap меньше общего числа delivery destinations. Если `overlaps_all_delivery_destinations`, значит feedback-кнопки могут уйти туда же, куда обычная лента, и настройку нужно пересмотреть.

Оценки пишутся в `data/lead-feedback.jsonl`. Негативные оценки (`Не ретушь`, `Съемка`, `Дизайн`, `Старое`, `Спам`) сразу переводят лид в `rejected`, чтобы он не всплывал повторно в ручной выдаче и автопостинге.

Сводка по живой обратной связи:

```bash
npm run feedback:summary
npm run feedback:summary -- --limit 50
```

В Telegram админ может вызвать `/feedback` или `/feedback 20`. Команда доступна только пользователям из `TELEGRAM_FEEDBACK_USER_IDS`; остальные whitelist-пользователи не видят админские кнопки и не получают summary.

CLI-команда читает `data/lead-feedback.jsonl`, джойнит события с `data/leads.json` и показывает `byAction`, `bySource`, `negativeBySource`, `negativeBySourceAction` и примеры плохих лидов. Это быстрый способ понять, какие источники или ключи дают мусор и что отключать/докручивать после теста.

Если у источника минимум 2 негативные оценки и доля негатива от всех оценок по этому источнику не ниже 60%, `/feedback` и `npm run feedback:summary` показывают `disableRecommendations` / `Кандидаты на отключение` с готовой командой `/disable_source source-id`. В Telegram `/feedback` также добавляет админские кнопки `Отключить source-id`; источник отключается только после нажатия админом, автоматически это не происходит.

API хранит заявки и отметки об отправке в `LEAD_STORE_FILE` (`data/leads.json` по умолчанию). Это защищает от повторной рассылки старых заявок после перезапуска API или изменения кода.

Статусы последних проверок источников сохраняются в `SOURCE_RUN_STORE_FILE` (`data/source-runs.json` по умолчанию), поэтому команда бота `/sources`, API `/sources` и `npm run bot:status` не теряют историю ошибок и последнего успешного сбора после рестарта API.

Автопостинг отправляет только заявки со статусом `new`. `rejected`, `archived`, `claimed` и `triaged` не уходят в автоматическую рассылку, даже если они свежие и имеют высокий score.

Полный сбор всех остальных marketplace/job-board источников не стоит ставить меньше 60 секунд. Для низкочастотных площадок без официального webhook нормальная частота - 5-15 минут, чтобы не перегружать источники и не ловить блокировки.

`BOT_AUTO_POST_FAST_SOURCE_IDS=telegram-public-watchlist` включает самый быстрый контур для публичных Telegram-каналов. По умолчанию он проверяется раз в 30 секунд, потому что Telegram-заявки быстро устаревают и публичный `t.me/s` слой не требует ключей.

Внутри Telegram-коннектора есть два keyword-слоя: полный список проверяет отобранные ретушные каналы по расширенному набору запросов, focused-слой проверяет broad-каналы (`freelanceoffer`, `FreelancehuntProjects`, `seaofwork`, `workDesignIT`, `hyperappstore`, `freten`) по короткому набору сильных ключей. Так бот не теряет ретушные посты, которые быстро ушли из последних сообщений канала, но fast-loop не раздувается до сотен лишних запросов.

`BOT_AUTO_POST_MARKET_SOURCE_IDS` включает отдельный быстрый контур для бирж, job-board источников и feed-мостов. По умолчанию он проверяется раз в 30 секунд и содержит все подключенные публичные marketplace/direct/job-board источники кроме Telegram и Threads, включая RU-слой HH, Zarplata.ru, Avito, Trudvsem, Rabota.ru, GorodRabot, SuperJob, Remote-job, Kadrof, Free-lance.ua и EN/foreign job-board/feed источники. Эти источники исключаются из полного сбора, чтобы не дублировать запросы.

`BOT_AUTO_POST_DYNAMIC_MARKET_SOURCES=true` дополнительно подтягивает из API все включенные `collectable` источники типов `marketplace`, `watchlist` и `official_api`, кроме fast/Threads/demo. Это защищает от ситуации, когда новый коннектор добавили в API, но забыли дописать его в длинный market-list: после рестарта бота он сам попадет в market-цикл и будет исключен из full-цикла, чтобы не дублировать сбор. Для уже подключенных waiting-источников вроде Brave/Firecrawl рестарт не нужен: после добавления ключа API начинает отдавать их как `collectable`, и следующий market-цикл подхватывает их сам.

Некоторые источники внутри этого минутного контура имеют собственный cooldown, чтобы не ловить блокировки и соблюдать правила площадок: например Jobicy проверяется не чаще раза в 4 часа, Arbeitnow/WorkingNomads/Behance - не чаще раза в час, Hubstaff Talent/Brave Search/Firecrawl Search - не чаще раза в 30 минут, Artisan Talent/Aquent/If You Could - не чаще раза в 10 минут, SimplyHired/Talent.com/Mediabistro/Robert Half/24 Seven/Dribbble/FashionUnited/Fashion Workie/Coroflot/EntertainmentCareers/Useme/OnlineJobs.ph - не чаще раза в 5 минут. Для быстрых бирж без внутреннего cooldown работает минутный сбор.

`BOT_AUTO_POST_THREADS_SOURCE_IDS=threads-keyword-search` включает отдельный контур Threads. По умолчанию он проверяется раз в 240 секунд: при `THREADS_QUERIES_PER_COLLECT=6` это около 2160 keyword-запросов в сутки и остается ниже лимита Meta 2200 запросов за rolling 24 часа. Не переносить Threads в 30-60 секунд без уменьшения `THREADS_QUERIES_PER_COLLECT`, иначе keyword search быстро превысит лимит.

`BOT_AUTO_POST_EXCLUDE_SOURCE_IDS` исключает источники из premium-автопоста, не удаляя коннектор и исторические лиды. Это режим для low-end bidding marketplaces, которые могут давать много дешевых заявок и портить ценность подписки. Исключенные лиды видны в `/queue` как `excluded` / `premium-excluded`, но не резервируются и не отправляются подписчикам.

Fast, market и full сборы могут идти параллельно. Отправка заявок в Telegram остается последовательной: бот сначала собирает источники, затем берет все свежие неанонсированные заявки и помечает их как `announced` после доставки во все настроенные направления, чтобы не было дублей и частично потерянных рассылок.

`BOT_AUTO_POST_SOURCE_CONCURRENCY=4` задает, сколько источников внутри fast/market контура бот проверяет одновременно. Это особенно важно для минутного market-контура: медленная площадка больше не блокирует проверку остальных. Значение ограничено диапазоном 1-8.

`DISABLED_SOURCE_IDS=source-a,source-b` выключает источники без удаления коннектора и без правки длинных `BOT_AUTO_POST_*_SOURCE_IDS`. Отключенный источник получает `enabled=false`, не собирается ни в full/fast/market, ни через ручной `/admin/collect/:sourceId`, но старые лиды в базе остаются для истории и анализа.

Для отключения без правки `.env` админ может использовать Telegram-команды:

```text
/disable_source telegram-public-watchlist
/enable_source telegram-public-watchlist
```

Эти команды доступны только `TELEGRAM_FEEDBACK_USER_IDS` и пишут runtime-блоклист в `DISABLED_SOURCE_STORE_FILE` (`data/disabled-sources.json` по умолчанию). Это основной способ быстро отключать мусорные источники после `/feedback` или `npm run feedback:summary`.

Команда `/source_admin` показывает текущий runtime-блоклист, waiting-источники и ошибки прямо в Telegram. Это удобнее, чем смотреть `npm run bot:status`, когда во время пилота надо быстро понять, почему источник не собирается или что именно надо настроить.

Команда `/fat_sources` показывает только жирный слой, без длинного списка остальных источников. Используйте ее после добавления ключей Brave/Firecrawl/feed/API, чтобы быстро увидеть, источник стал `ready` или все еще `waiting`. Для точечного статуса используйте `/fat_sources brave`, `/fat_sources firecrawl`, `/fat_sources upwork`, `/fat_sources custom`.

Команда `/fat_check` запускает ручной сбор только по жирным источникам, которые уже стали `collectable`. Waiting-источники не дергаются и не тратят лимиты; они остаются в checklist до добавления ключей/feed URL. Команда доступна только `TELEGRAM_FEEDBACK_USER_IDS`. Чтобы не тратить лимиты всех API сразу, используйте точечные варианты: `/fat_check brave`, `/fat_check firecrawl`, `/fat_check upwork`, `/fat_check fiverr`, `/fat_check custom`, `/fat_check threads`, `/fat_check adzuna`, `/fat_check jooble`.

Команда `/setup_sources` показывает тот же waiting-слой как checklist: какие переменные записать в `.env`, какая команда validate есть для источника и что источник должен дать пилоту. Это быстрый путь включить Brave/Firecrawl, SuperJob или feed-мост без поиска по документации. Для точечной инструкции используйте `/setup_sources brave`, `/setup_sources firecrawl`, `/setup_sources upwork`, `/setup_sources fiverr`, `/setup_sources custom`, `/setup_sources threads`, `/setup_sources adzuna`, `/setup_sources jooble`, `/setup_sources superjob`.

Команда `/admin_latest` нужна для пилота, когда `sendable=0`, но нужно посмотреть качество уже собранных fresh qualified заявок. Она отправляет preview только в feedback destinations, показывает admin feedback-кнопки и не меняет `announcedAt`, поэтому ретушеры не получают повторные тестовые сообщения.

До рестарта Telegram-бота тот же checklist можно получить из терминала:

```bash
npm run sources:setup
npm run sources:setup -- --source brave
npm run sources:setup -- --source firecrawl
```

Записать ключи или feed URL без ручного редактирования `.env` можно так:

```bash
npm run sources:configure -- --source brave
npm run sources:configure -- --source firecrawl
npm run sources:configure -- --source upwork
```

Секретные значения вводятся интерактивно и не печатаются обратно. Для проверки без записи есть `--dry-run`.

Источники со статусом `waiting` не участвуют в fast/market/full сборе, пока для них не настроены нужные ключи или feed URL. Они остаются видимыми в `/sources`, `/status` и `npm run bot:status`, но не тратят частые циклы проверки.

Внутри полного API-сбора источники проверяются параллельно с ограничением `COLLECT_CONCURRENCY=6`. Это ускоряет цикл всех площадок, но не открывает безлимитные одновременные запросы. Значение ограничено диапазоном 1-12.

`BOT_AUTO_POST_SEND_INTERVAL_SECONDS=5` включает отдельный send-only контур: каждые 5 секунд бот проверяет уже сохраненные свежие заявки и отправляет их без ожидания следующего сбора. Это нужно для webhook/manual/external источников: если заявка пришла через `POST /admin/ingest/leads`, она уходит в Telegram почти сразу, а не на ближайшем fast/full collect.

Bot API client делает короткие retry при временном `fetch failed` или `502/503/504`, чтобы hot-reload API или короткий сетевой сбой не ломал отправку/announce. Количество попыток можно задать через `BOT_API_RETRY_ATTEMPTS` (по умолчанию 5). Ошибки `4xx` не ретраятся и остаются видимыми.

Для рабочего webhook-ingest дата выбирается так: сначала `postedAt` из внешнего источника, потом `receivedAt` от automation/email-parser, потом время ingest. По умолчанию `WEBHOOK_INGEST_MISSING_DATE_IS_FRESH=true`, поэтому свежая заявка без даты публикации не отваливается из автопоста как `unknownDate`. Для архивной загрузки старых записей поставь `WEBHOOK_INGEST_MISSING_DATE_IS_FRESH=false`.

Этот же контур забирает email/job-alert заявки из `POST /admin/ingest/email`: после успешного ingest заявка проходит общий score-фильтр и уходит в бот примерно на ближайшем send-only цикле.

Для Upwork/Fiverr/custom feed мостов перед включением URL в `.env` используйте `npm run feed:validate -- --source upwork --url ...`, `--source fiverr` или `--source custom`. Для Brave/Firecrawl перед рабочим включением ключа используйте `npm run search:validate -- --source brave` или `--source firecrawl`. Форматы bridge-лент и команды проверки описаны в `docs/FEED_BRIDGES.md`.

Gated-источники и validate-команды читают ключи/feed URL из проектных `.env` и `.env.local` через общий загрузчик. Значения из `.env.local` перекрывают `.env`; если в файлах значения нет, используется обычный `process.env`. Это нужно, чтобы Brave/Firecrawl/Upwork/Fiverr/custom feeds/Adzuna/Jooble/Threads настраивались одинаково и не расходились между runtime и validate-скриптами. Уже запущенный старый процесс все равно должен быть один раз перезапущен, чтобы подхватить эту версию кода.

`BOT_AUTO_POST_LIMIT=0` означает без лимита: за один проход бот отправит все новые заявки, которые прошли фильтр.

`BOT_AUTO_POST_MAX_AGE_HOURS=72` означает, что в автопостинг попадают только свежие заявки за последние 72 часа.

`BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES=false` защищает от старых вакансий без даты публикации. `/latest` и `bot:send-test` используют тот же фильтр. Unknown-date заявки можно смотреть через web/API или принудительно включить в ручной и автоматический вывод, если поставить `true`.

`BOT_SOURCE_HEALTH_ALERTS_ENABLED=true` включает служебные уведомления в Telegram, если активный scheduled-источник подтвержденно перешел в `error` или восстановился обратно в `ok`. Первый снимок после старта используется как baseline, поэтому текущие старые ошибки не спамятся при каждом рестарте.

`BOT_SOURCE_HEALTH_INTERVAL_SECONDS=300` задает частоту проверки статусов источников для этих уведомлений.

`BOT_SOURCE_HEALTH_ERROR_THRESHOLD=2` задает, сколько проверок подряд источник должен быть в `error`, прежде чем бот отправит красный alert. При дефолтном значении один временный `500`, который через следующую проверку стал `ok`, не создает пару сообщений `упал/восстановился`. Зеленый alert отправляется только если перед этим уже был отправлен красный.

## Диагностика источников

`/sources` возвращает `run.status`, `run.lastCheckedAt`, `run.lastCollected`, `run.lastImported`, `run.lastUpdated`, `run.lastDurationMs` и `run.lastError` по каждому источнику в текущем запуске API. `lastImported` означает реально новые заявки, а не весь объем перепроверенной ленты. В web-интерфейсе это отображается точкой возле источника: серый - еще не проверялся, зеленый - последний сбор успешен, красный - ошибка.

`/admin/autopost/diagnostics` показывает, почему свежие неанонсированные заявки не ушли в бот: низкий score, старая дата, неизвестная дата, неподходящий статус, демо-источник или некорректная дата. `npm run bot:status` использует этот endpoint и печатает `autoPostCandidates`, `autoPostUnannounced` и счетчики причин отсечения.

Команда бота `/status` использует этот же endpoint и показывает операционный срез прямо в Telegram: включен ли автопостинг, куда идет отправка, какие интервалы активны, сколько заявок сейчас готово к отправке и какие источники падают.

`npm run bot:status` и `/status` также показывают freshness источников: сколько активных источников давали лиды в текущем автопост-окне (`BOT_AUTO_POST_MAX_AGE_HOURS`), сколько источников вообще имеют историю лидов и какие источники дали самые последние заявки. Отдельно показывается `qualifiedLead`/`sourceQualifiedFreshness`: это последняя заявка источника, которая прошла минимальный score (`BOT_AUTO_POST_MIN_SCORE`) и финальный autopost-фильтр `off_topic`, а не просто любой собранный пост. Это главный быстрый ответ на вопрос “бот молчит потому что сломался, потому что источник гонит шум или потому что свежих релевантных заявок сейчас нет”.

`autoPostInventory` в `npm run bot:status` отделяет общий свежий поток от очереди отправки: `fresh` - все свежие лиды в окне, `freshAnnounced` - уже отправленные, `freshUnannounced` - еще не отправленные/не зарезервированные, `freshReserved` - временно взятые текущим send-loop, `freshStatus` - статус свежих лидов (`new/triaged/claimed/rejected/archived`). Это помогает быстро понять, почему при наличии свежих лидов `autoPostCandidates` может быть нулем.

`autoPostQualified` показывает только свежие лиды, которые прошли минимальный score (`BOT_AUTO_POST_MIN_SCORE`): `fresh` - все свежие qualified лиды, `announced` - уже отправленные, `unannounced` - еще не отправленные/не зарезервированные, `sendable` - реально готовые к отправке сейчас. Если `autoPostInventory fresh` большой, а `autoPostQualified fresh` маленький, проблема в шуме источников или scoring. Если `autoPostQualified fresh` большой, но `sendable=0`, значит релевантные свежие заявки уже отправлены или изменили статус.

Если основная причина отсечения `lowScore`, `npm run bot:status` печатает `autoPostLowScoreSources` и `autoPostLowScorePreview`. Сначала смотри эти строки: если там мусорные источники, их надо сужать или отключать; если там нормальные ретушные заявки, надо добавлять точечные positive-сигналы в scoring.

Для Upwork/Fiverr используются feed-переменные:

- `UPWORK_FEED_URLS`
- `UPWORK_FEED_AUTH_HEADER`
- `FIVERR_BRIEFS_FEED_URLS`
- `FIVERR_BRIEFS_FEED_AUTH_HEADER`
- `CUSTOM_RETOUCH_FEED_URLS`
- `CUSTOM_RETOUCH_FEED_AUTH_HEADER`

URL-ы могут вести на RSS, Atom, JSON API или собственный automation bridge. Upwork/Fiverr feed-источники помечаются в боте как зарубежные/abroad-only и не должны продаваться как рабочий канал для ретушеров, находящихся в РФ.

`CUSTOM_RETOUCH_FEED_URLS` - общий слой для новых источников без отдельного коннектора: Google Alerts, официальные RSS job board'ов, Make/Zapier/email-parser JSON, небольшие публичные доски. Каждый URL указывается с новой строки или через запятую. В автопостинг попадут только элементы, которые прошли общий retouch scoring.

## Webhook ingest

Для источников без безопасного прямого парсинга есть универсальный вход:

```bash
POST /admin/ingest/leads
```

Перед подключением Make/Zapier/custom bridge можно проверить payload без записи в базу и без Telegram-отправки:

```bash
npm run ingest:validate -- --sample webhook
npm run ingest:validate -- --type webhook --file payload.json
npm run ingest:validate -- --type webhook --file payload.json --strict
```

`--strict` завершится с ошибкой, если ни одна заявка не стала `SENDABLE`.

Для проверки прямо из automation есть HTTP-вариант:

```bash
POST /admin/ingest/validate
```

Тело запроса:

```json
{
  "type": "webhook",
  "payload": {
    "sourceId": "external-webhook-ingest",
    "title": "Product photo retouching for ecommerce catalog",
    "body": "Need color correction and background cleanup.",
    "url": "https://example.com/job/123"
  }
}
```

Endpoint использует ту же авторизацию `INGEST_WEBHOOK_TOKEN`, возвращает `sendable`, `score`, `qualified`, причины отсечения и не пишет заявку в базу.

Если задан `INGEST_WEBHOOK_TOKEN`, запрос должен передать токен одним из способов:

```bash
X-Retouch-Ingest-Token: <token>
Authorization: Bearer <token>
```

Одиночная заявка:

```json
{
  "sourceId": "upwork-photo-jobs",
  "externalId": "upwork-job-123",
  "title": "Product photo retouching for ecommerce catalog",
  "body": "Need color correction, background cleanup and consistent product images.",
  "url": "https://example.com/job/123",
  "budget": "$150",
  "postedAt": "2026-06-10T18:30:00.000Z",
  "receivedAt": "2026-06-10T18:31:00.000Z",
  "languageHint": "en",
  "metadata": {
    "abroadOnly": true
  }
}
```

Пакет заявок:

```json
{
  "items": [
    {
      "sourceId": "fiverr-photo-briefs",
      "externalId": "brief-456",
      "title": "Photo restoration and retouching",
      "description": "Restore an old family photo and remove scratches.",
      "budget": "$40",
      "languageHint": "en"
    }
  ]
}
```

Если `postedAt` не передан или не распарсился, API поставит текущую дату и отметит `metadata.postedAtKnown=false`. Такие заявки можно смотреть в ленте, но автопостинг по умолчанию не отправляет unknown-date записи, чтобы не пушить старье.

## Email/job-alert ingest

Для Upwork/Fiverr/Indeed/LinkedIn/Google Alerts и других источников, где прямой парсинг личного кабинета нельзя делать надежно, есть отдельный вход для писем:

```bash
POST /admin/ingest/email
```

Перед подключением email-parser/job-alert bridge можно проверить письмо локально:

```bash
npm run ingest:validate -- --sample email
npm run ingest:validate -- --type email --file email-payload.json
npm run ingest:validate -- --type email --file email-payload.json --strict
```

HTTP validate для email использует тот же endpoint:

```json
{
  "type": "email",
  "payload": {
    "provider": "Upwork",
    "subject": "Upwork Job Alert: Photo retoucher needed",
    "html": "<p>Need product photo retouching.</p><a href=\"https://example.com/job/1\">View job</a>"
  }
}
```

Авторизация такая же, как у `POST /admin/ingest/leads`: `X-Retouch-Ingest-Token` или `Authorization: Bearer <token>`, если задан `INGEST_WEBHOOK_TOKEN`.

Одиночное письмо:

```json
{
  "provider": "Upwork",
  "subject": "Upwork Job Alert: Photo retoucher needed for product photos",
  "from": "Upwork <alerts@upwork.com>",
  "date": "2026-06-10T18:30:00.000Z",
  "receivedAt": "2026-06-10T18:31:00.000Z",
  "messageId": "<upwork-photo-retouch-1@example.com>",
  "html": "<p>Client needs photo retouching and color correction for ecommerce product photos. Paid job.</p><a href=\"https://www.upwork.com/jobs/photo-retoucher_~0123\">View job</a>"
}
```

Пакет из email-parser/automation:

```json
{
  "items": [
    {
      "provider": "Google Alerts",
      "subject": "Google Alert - looking for photo editor",
      "text": "Need photo editor for wedding photo editing. https://example.com/job/1"
    },
    {
      "provider": "Fiverr",
      "subject": "Fiverr Brief: background removal photo task",
      "text": "Paid background removal for 40 product photos. https://example.com/job/2"
    }
  ]
}
```

API сам:

- определяет provider по `provider/from/subject/body`;
- вытаскивает первую полезную ссылку, чистит `utm_*` и Google redirect `url/q/u`;
- ставит `sourceId=email-alert-ingest`, если sourceId не передан явно;
- сохраняет `metadata.ingest=email`, `metadata.provider`, `metadata.postedAtKnown`;
- прогоняет заявку через общий retouch scoring уже в `LeadStore`.

Для Upwork/Fiverr, даже если заявка пришла через email, бот показывает зарубежную пометку.

Дата для email-ingest выбирается так: сначала `date` из письма, потом `receivedAt` из email-parser/automation, потом время ingest. По умолчанию `EMAIL_INGEST_MISSING_DATE_IS_FRESH=true`, поэтому alert без `date/receivedAt` считается свежим по моменту получения и может уйти в автопост. Для архивного импорта старых писем поставь `EMAIL_INGEST_MISSING_DATE_IS_FRESH=false`, тогда письма без даты получат `postedAtKnown=false` и не попадут в автопост при стандартном `BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES=false`.
