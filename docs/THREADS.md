# Threads keyword search

## Что подключено

Источник `threads-keyword-search` использует официальный Threads API:

- endpoint: `https://graph.threads.net/v1.0/keyword_search`;
- режим: `RECENT`;
- лимит: `25` результатов на ключ;
- ротация: `6` ключей за один сбор;
- отдельный автопост-контур: `BOT_AUTO_POST_THREADS_INTERVAL_SECONDS=240`;
- окно свежести: `72` часа;
- replies по умолчанию не берём.

Кнопка в Telegram ведёт на `permalink` поста Threads.

## Что нужно для запуска

В локальный `.env` нужно добавить:

```bash
THREADS_ACCESS_TOKEN=...
```

Токен должен иметь permissions:

- `threads_basic`;
- `threads_keyword_search`.

Важно: пока app не approved для `threads_keyword_search`, Meta ищет только по постам авторизованного пользователя. После approval доступны публичные посты.

## Лимиты

Meta ограничивает keyword search до 2 200 запросов на пользователя за rolling 24 часа. При `THREADS_QUERIES_PER_COLLECT=6` и отдельном Threads-интервале 240 секунд получается около 2 160 запросов в сутки.

Если менять интервал бота или количество ключей, держим формулу:

```text
queries_per_day = THREADS_QUERIES_PER_COLLECT * (86400 / BOT_AUTO_POST_THREADS_INTERVAL_SECONDS)
```

## Настройки

```bash
THREADS_SEARCH_TYPE=RECENT
THREADS_LIMIT=25
THREADS_QUERIES_PER_COLLECT=6
THREADS_LOOKBACK_HOURS=72
THREADS_INCLUDE_REPLIES=false
THREADS_STATE_FILE=data/threads-state.json
THREADS_EXTRA_KEYWORDS=
```

`THREADS_EXTRA_KEYWORDS` принимает дополнительные ключи через запятую. Если ключ начинается с `#`, он пойдёт как topic tag search.
