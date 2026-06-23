# Filters

Качество источников отдельно проверяется feedback-кнопками, но сейчас до автопоста уже есть три слоя отсечки: общий скоринг, финальный `off_topic`-фильтр автопоста и локальные фильтры коннекторов.

## Основные минус-ключи

Эти слова/темы снижают score в [scoring.ts](../apps/api/src/core/scoring.ts) и могут не пустить заявку в Telegram:

- Видео: `video editing`, `video editor`, `reels`, `shorts`, `монтаж видео`, `видеограф`, `видеомейкер`.
- Фотосъемка вместо ретуши: `photographer needed`, `professional photographer`, `need a photographer`, `product photography`, `portrait photography`, `фотосесс`, `нужен фотограф`, `требуется фотограф`, `фотограф на съем`, `репортажная съем`.
- Дизайн/маркетинг вместо фотообработки: `logo design`, `logo replacement`, `mockup`, `branding`, `graphic designer`, `thumbnail`, `smm`, `продвижение`, `креатив`, `баннер`, `логотип`, `презентац`, `инфографик`.
- Сайты и соцсети: `wordpress`, `website images`, `сайт`, `linkedin`, `яндекс картах`.
- 3D/чертежи/игровые модели: `чертеж`, `3d`, `3д`, `3d модел`, `3d печат`, `stl`, `моделлер`, `майнкрафт`.
- Marketplace/listing/SEO вместо ретуши: `product listing`, `amazon listing`, `seller account`, `plan of action`, `flipkart`, `seo`, `product descriptions`, `создать карточку товара`, `карточку товара`, `маркетплейс`, `сборк каталога`, `верстк каталога`.
- Полиграфия/верстка: `album design`, `press-ready`, `typography`, `layout`, `полиграф`, `готовыми макетами`.
- AI/generative без фото-ретуши: `ai креатор`, `ии креатор`, `ai визуализатор`, `нейросет`, `midjourney` режутся только если рядом нет сильного сигнала ретуши/обработки фото. `AI + ретушь/обработка фото` оставляем на тест. `age progression`, `замена одежды`, face-swap и видео остаются в отсечке.
- Явный мусор: `вокал`, `вокалист`, `скам`, `scam`, email-рассылки, `ретушер-продавец`, `детский парк`.
- Самореклама исполнителя: `ищу работу ретушер`, `ищу заказы`, `принимаю заказы`, `сделаю ретуш`, `оказываю услуги`, `мои услуги`.

## Финальный autopost-фильтр

[autopost.ts](../apps/api/src/core/autopost.ts) требует прямой retouch/photo-editing сигнал и режет `off_topic`, даже если score высокий.

Пропускающие сигналы: `retoucher`, `retouching`, `photo editing`, `photo restoration`, `background removal`, `remove object/person/background`, `color correction ... photos`, `ретуш`, `ретушер`, `обработать фото`, `восстановить фото`, `убрать фон/блик/объект`, `цветокоррекц`.

Жестко режутся:

- Заголовки про `video`, `reels`, `thumbnail`, `after effects`, `motion graphics`, `data entry`, `virtual assistant`, `campaign`, `backend`, `api`, `shopify`, `photographer`, `photo shoot`, `фотограф`, `съемка`, `видеограф`, `вокал`, `презентация`, `карточка товара`.
- Тексты про `footage`, `clips`, `subtitles`, `audio`, `visual effects`, `spreadsheet`, `product descriptions`, `seller account`, `plan of action`, `instagram posts`, `malware`, `django`, `shopify`, `футаж`, `видеоролик`, `озвучка`, `хромакей`, `.aep`.
- Low-value local roles: `копировальный центр`, `фото на документ`, `портретный фотограф/ретушер`, `предметный фотограф - ретушер`, портфолио именно по `предметной съемке`, адреса съемок и роли помощника фотографа. Такие карточки остаются в базе как research, но не попадают в premium-автопост.
- Generic Photoshop/composition tasks без прямой ретуши: `фотошоп сделать картинку`, `сделать аналогичную картинку`, `наложить на фон`, `добавить значок/элемент`. Прямые заявки на `ретушь фото`, `цветокоррекцию`, `убрать детали/складки` остаются допустимыми.
- Всегда off-topic: `windows installer`, `portable exe`, `source code`, `model training`, `passport photo cropper`, `акриловые брелки`, `лазерная резка`, `уф-печать`, `cut_line`, `bleed`, `замена лица`, `журнальная обложка`, `папарацци`. AI-роли режутся только без фото/ретушь-контекста.

## Источники, исключенные из premium-автопоста

`BOT_AUTO_POST_EXCLUDE_SOURCE_IDS` сейчас режет доставку в premium-ленту, но не удаляет лиды из базы:

- `upwork-photo-jobs`
- `fiverr-photo-briefs`
- `freelancer-projects`
- `guru-photo-retouch-jobs`
- `truelancer-photo-editing`
- `peopleperhour-image-editing`
- `workana-photo-editing`
- `designcrowd-photoshop-jobs`
- `onlinejobsph-photo-jobs`

## Локальные фильтры коннекторов

Часть источников дополнительно режет шум до импорта. Примеры:

- Avito отсекает `памятник`, `ритуальн`, `гранит`, `гравир`, `станок`, `лазер`, `чпу`, `видеограф`, `вокал`, `продавец`, `администратор`, `курьер`, `водитель`, `оператор call`, `мастер маникюр`, а также мягко режет `нужен фотограф` и `репортажная съем`.
- HH/Zarplata/Rabota/Rabota1000/GorodRabot/SuperJob режут вакансии продавцов, курьеров, водителей, операторов, менеджеров, администраторов, SMM/маркетологов и видео-роли, если в заголовке нет прямой ретуши.
- EN job-board источники режут `video`, `videographer`, `photographer`, `producer`, `director`, `manager`, `coordinator`, `merchandise`, `tailoring`, `sewing`, `data contributor`, `photo libraries` и похожие неретушные роли.
