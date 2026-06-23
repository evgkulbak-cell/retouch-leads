# Production deploy

## Что это решает

Локальный `npm run bot:start` работает только пока Mac включен, не спит и процесс жив. Для платной подписки нужен независимый runtime: VPS/cloud/container или явно настроенный Mac-сервер.

Этот проектный deploy-пакет не выполняет системные действия автоматически. Он дает проверяемые шаблоны, которые можно применить на сервере.

## VPS/systemd

Предполагаемый путь на сервере: `/opt/retouch-leads`.

```bash
npm ci
npm run build
cp deploy/env.production.example .env
# заполнить .env секретами и destination id
sudo cp deploy/systemd/retouch-leads.service /etc/systemd/system/retouch-leads.service
sudo systemctl daemon-reload
sudo systemctl enable --now retouch-leads
```

После запуска:

```bash
npm run runtime:portable-check
npm run deploy:preflight:vps
npm run deploy:verify -- --mode vps
npm run production:readiness
npm run bot:status
curl http://localhost:4310/health
journalctl -u retouch-leads -f
```

`PRODUCTION_RUNTIME_MODE=vps` ставить только после фактического запуска на VPS/systemd. После рестарта `npm run bot:status` должен показать `mode=vps`. На локальном Mac не ставить, иначе `production:readiness` будет красным из-за несовпадения runtime manifest.

## VPS/container

Контейнерный вариант использует [Dockerfile](../Dockerfile) и [docker-compose.prod.yml](../deploy/docker-compose.prod.yml). Он поднимает API и Telegram-бота одним сервисом, монтирует `data/` как постоянное хранилище и выставляет `PRODUCTION_RUNTIME_MODE=container`.

На сервере:

```bash
cp deploy/env.production.example .env
# заполнить .env секретами и Telegram destination id
mkdir -p data
npm run deploy:preflight:container
docker compose -f deploy/docker-compose.prod.yml up -d --build
docker compose -f deploy/docker-compose.prod.yml ps
docker compose -f deploy/docker-compose.prod.yml logs -f retouch-leads
```

Проверка:

```bash
npm run runtime:portable-check
curl http://localhost:4310/health
docker compose -f deploy/docker-compose.prod.yml exec retouch-leads npm run bot:status
docker compose -f deploy/docker-compose.prod.yml exec retouch-leads npm run production:readiness
npm run deploy:verify -- --mode container
```

`PRODUCTION_RUNTIME_MODE=container` считать подтвержденным только после фактического запуска контейнера на VPS/cloud. `bot:status` должен показать `mode=container container=yes`. Локально на Mac это все еще зависит от Mac.

## Production runner

На сервере используется:

```bash
npm run bot:stack:prod
```

Он запускает:

- `npm --workspace apps/api run start`
- `npm --workspace apps/bot run start`

Перед этим обязателен `npm run build`, потому что production runner работает из `dist`, а не через `tsx watch`.

## Данные

Сейчас storage файловый:

- `data/leads.json`
- `data/source-runs.json`
- `data/disabled-sources.json`
- `data/lead-feedback.jsonl`

Для VPS это должен быть постоянный диск/volume. Перед переносом с Mac нужно перенести `data/`, если нужна история лидов и announced state.

Безопасный snapshot для переноса:

```bash
npm run data:snapshot
```

Он создает `artifacts/retouch-leads-data-snapshot.tar.gz` и включает только:

- `data/leads.json` - база лидов, статусы и `announcedAt`;
- `data/source-runs.json` - история последних сборов источников;
- `data/disabled-sources.json` - runtime-отключения шумных источников;
- `data/lead-feedback.jsonl` - оценки качества.

Snapshot не включает `data/bot-runtime.json`, lock-файлы, pid-файлы, LaunchAgent plist, логи или `.env`. Эти файлы должны создаваться новым production runtime на сервере.

## Expansion source

Для `production:readiness` одного RU-слоя мало. Нужно включить хотя бы один расширяющий источник:

```bash
npm run sources:connect-search -- --source brave
npm run sources:connect-search -- --source firecrawl
npm run sources:configure -- --source custom
npm run sources:configure -- --source superjob
npm run sources:fat-check -- --config-only
```

Careerist/Avito/Rabota1000 уже подключены как no-key RU expansion-источники. Они не требуют настройки, но production-gate все равно остается красным без независимого runtime и feedback evidence.

Без ключей/API лучше начинать с `custom-retouch-feeds` или защищенного ingest:

- `CUSTOM_RETOUCH_FEED_URLS=data/custom-retouch-feed.json` - локальный project-файл, который пишет Make/Zapier/свой парсер;
- `CUSTOM_RETOUCH_FEED_URLS=https://...` - внешний RSS/Atom/JSON feed;
- `POST /admin/ingest/leads` или `POST /admin/ingest/email` - event ingest, почти мгновенно попадает в send-loop.

Для event ingest в production обязательно:

```dotenv
INGEST_WEBHOOK_TOKEN=<strong-random-token>
PRODUCTION_EVENT_INGEST_READY=true
```

`PRODUCTION_EVENT_INGEST_READY=true` ставить только после фактического подключения внешнего bridge. Upwork для РФ по умолчанию исключен из premium-автопоста.

## Gate

Перед продажей дорогой подписки:

```bash
npm run pilot:check
npm run feedback:summary -- --production
npm run feedback:summary -- --production --review-limit 20
npm run deploy:verify -- --mode container
npm run production:readiness -- --strict
npm run production:report
```

`pilot:check` отвечает “бот работает”. `feedback:summary -- --production --review-limit 20` показывает, достаточно ли оценок качества, какие источники шумят и какие доставленные заявки еще надо оценить. В Telegram это же закрывается командой `/feedback_queue 20`. `production:readiness` отвечает “это можно продавать как дорогую подписку” и печатает `Next actions`, если до production еще остались конкретные шаги. `production:report` собирает read-only markdown-отчет в `artifacts/retouch-leads-launch-report.md`: verdict, blockers, transfer artifacts и command evidence.
