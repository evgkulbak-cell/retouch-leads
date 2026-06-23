# Go live checklist

## Текущее состояние

Локальный пилот запускается командой:

```bash
npm run bot:start
npm run pilot:readiness
```

Готовое состояние пилота: `Pilot status: runnable`, `API health: ok`, `Telegram dryRun=false`, `Blockers: 0`.

## Что не закрывается кодом

`production:readiness` не должен становиться зеленым на обычном Mac. Для дорогой подписки нужен реальный независимый runtime:

- VPS/container: `mode=container container=yes`;
- VPS/systemd: `mode=vps`;
- серверный Mac с реально установленным LaunchAgent: `mode=mac-launchagent-installed`.

Нельзя просто поставить переменную локально: readiness специально сверяет ее с runtime manifest запущенного бота.

## Самый простой production вариант без администрирования VPS

Render Blueprint:

1. Создать приватный GitHub/GitLab/Bitbucket репозиторий и залить туда проект.
2. Открыть Render Blueprint:

```text
https://dashboard.render.com/blueprint/new
```

3. Выбрать репозиторий с этим проектом.
4. Render прочитает `render.yaml`.
5. Заполнить секреты:
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_ALLOWED_USER_IDS` или `TELEGRAM_TARGET_CHAT_ID`
   - при необходимости `TELEGRAM_FEEDBACK_USER_IDS`, `TELEGRAM_FEEDBACK_DESTINATION_IDS`
6. Нажать `Apply`.

Для этого бота нужен always-on сервис. В `render.yaml` выбран `plan: starter`, потому что free web service может засыпать и ломать постоянный Telegram polling.

После деплоя:

```bash
npm run production:readiness
```

В Render Shell или через локальный доступ к сервису `bot:status` должен показать `mode=container container=yes`.

## Production вариант на своем VPS

На VPS с Docker:

```bash
npm run deploy:bundle
npm run data:snapshot
cp deploy/env.production.example .env
# заполнить TELEGRAM_BOT_TOKEN и TELEGRAM_ALLOWED_USER_IDS или TELEGRAM_TARGET_CHAT_ID
npm run deploy:preflight:container
docker compose -f deploy/docker-compose.prod.yml up -d --build
docker compose -f deploy/docker-compose.prod.yml exec retouch-leads npm run bot:status
docker compose -f deploy/docker-compose.prod.yml exec retouch-leads npm run production:readiness
npm run deploy:verify -- --mode container
```

Если Docker Compose поднялся правильно, `bot:status` внутри контейнера покажет `mode=container container=yes`.

## Финальный production gate

```bash
npm run deploy:verify -- --mode container
npm run production:readiness
```

Кодовая часть готова, когда остаются только осознанные внешние пункты:

- feedback evidence, пока качество проверяется вручную;
- paid/API/feed источники, если решено подключать Brave, Firecrawl, Threads, Adzuna, Jooble, SuperJob или custom feeds.

## Быстрая проверка качества

В Telegram:

```text
/feedback_queue 20
```

Или в CLI:

```bash
npm run feedback:summary -- --production --review-limit 20
```
