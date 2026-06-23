# Заявки для ретушеров

MVP-продукт для курса ретуши: система собирает заявки из разных источников, нормализует их, убирает дубли, оценивает релевантность и показывает ученикам в рабочем кабинете.

## Что уже есть

- API на Fastify с демо-источником, скорингом, дедупликацией и действиями по заявкам.
- Web-кабинет на React/Vite: фильтры, список заявок, карточка деталей, статусы источников.
- Telegram bot workspace с dry-run режимом, whitelist, `/latest`, автопостингом и inline-кнопками.
- Production runner для VPS/systemd и Docker Compose container runtime с persistent `data/`.
- Render Blueprint для managed container deploy: `render.yaml`.
- Portable runtime check: `npm run runtime:portable-check`.
- Документация по архитектуре, источникам и дорожной карте.
- `.env.example` без секретов.

## Быстрый старт

```bash
npm install
npm run dev:api
```

В отдельном терминале:

```bash
npm run dev:web
```

По умолчанию API поднимается на `http://localhost:4310`, web-интерфейс на `http://localhost:5173`.

Telegram dry-run:

```bash
npm run bot:send-test
```

Команда дергает API, собирает тестовые источники и печатает сообщения, которые ушли бы в Telegram. Для реального запуска нужен `TELEGRAM_BOT_TOKEN` и whitelist пользователей в `.env`.

## MVP-логика

1. Коннектор получает сырую заявку.
2. Система определяет язык, теги, срочность и примерную релевантность.
3. Заявка дедуплицируется по URL, внешнему ID или отпечатку текста.
4. Ученик видит нормализованную карточку и кнопку для перехода на страницу заказа.

## Следующий практический шаг

Подключить первые реальные источники без обхода правил площадок:

- Telegram: боты/каналы, где есть разрешенный доступ.
- Kwork / FL.ru / Freelance.ru / FreelanceJob / Weblancer: публичные источники уже подключены как автоматическая лента.
- Threads: официальный keyword search подключен в коде; для реального сбора нужен `THREADS_ACCESS_TOKEN` с `threads_basic` и `threads_keyword_search`.
- Reddit PhotoshopRequest: отключен из основной ленты из-за нестабильного качества заявок.
- HH / Zarplata.ru / Avito: подключены как RU job-board источники через публичную поисковую выдачу и embedded vacancy JSON; официальный HH API из текущей среды возвращает 403.
- Freelancer: отложен для учеников за границей; для РФ не показываем как рабочий источник.
- Upwork: API или сохраненные поиски при наличии разрешений.
- Ручной импорт: заявки из Instagram/Telegram/Taplink/GetCourse, которые нельзя безопасно парсить автоматически.

См. [docs/GO_LIVE.md](docs/GO_LIVE.md), [docs/TELEGRAM_BOT.md](docs/TELEGRAM_BOT.md), [docs/PRODUCTION_DEPLOY.md](docs/PRODUCTION_DEPLOY.md), [docs/FILTERS.md](docs/FILTERS.md) и [docs/THREADS.md](docs/THREADS.md).
