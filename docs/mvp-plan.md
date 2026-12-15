# Get Sosed — минимальные доработки для запуска MVP

## Context

Нужен минимальный набор доработок, чтобы запустить сервис для реальных пользователей. План составлен по свежему просмотру кода ветки `feature/essentials` (HEAD `d9f3a04`). Файл `docs/p0-progress.md` не использовался и удаляется в задаче T0.

Текущие пробелы:
- **Утечки ПДн.** Публичный `GET /api/listings/:id` отдаёт email автора (`server/src/service/listingService.ts:61`). Публичный `GET /api/likes/:id` отдаёт полный профиль с телефоном (`likeService.ts:12-25`). `GET /api/users` отдаёт всех пользователей с email любому авторизованному (`userService.ts:25`). В списке диалогов виден email собеседника (`userService.ts:37`).
- **Нет управления объявлениями.** Объявление нельзя отредактировать, снять или удалить. У админа нет никаких действий.
- **Аккаунт.** Нет подтверждения email, сброса и смены пароля, удаления аккаунта. Logout не отзывает refresh-токен.
- **Защита.** `cors()` открыт для всех, нет rate limit на вход и регистрацию, нет security-заголовков и глобального обработчика ошибок. Access-токен живёт 5 секунд (`configs/jwtConfig.ts:5`: строка `"5000"` трактуется как мс). WebSocket без проверки Origin и heartbeat.
- **Нагрузка.** `GET /api/listings` и `POST /api/listings/filters` работают без лимита. Нет индексов и уникальности лайков.
- **Клиент.** Нет error boundary: ошибка рендера или чанка после деплоя даёт белый экран. Нет meta/OG-тегов, юридических страниц и согласия на обработку ПДн. Есть мусор: `client/123.ts`, `console.log`.
- **Эксплуатация.** Нет `/api/health` и graceful shutdown. nginx режет тело запроса на 20 МБ при лимите сервера 10 × 10 МБ. Бэкапы делаются только перед деплоем, фото не бэкапятся.

Решения пользователя: сброс пароля и подтверждение email при регистрации нужны. У админа должны быть кнопки модерации в UI.

## Решения владельца продукта (вне кода, до запуска)
1. SMTP-провайдер и домен отправителя с SPF/DKIM. Без них письма подтверждения и сброса не дойдут. Выбран SMTP.bz (Free) с доменом `flatfellow.com`, шаги в `docs/smtp-bz-setup.md`.
2. Домен вместо `get-sosed.duckdns.org` (`Caddyfile`) и `PUBLIC_URL`. Куплен `flatfellow.com`, `Caddyfile` обновлён; DNS, `PUBLIC_URL` и Яндекс Карты — по `docs/smtp-bz-setup.md`.
3. Тексты «Политики конфиденциальности» и «Пользовательского соглашения», email поддержки.
4. **152-ФЗ.** Цены в ₽, аудитория в РФ. Сервер на AWS, а закон требует хранить ПДн граждан РФ на территории РФ (ст. 18 ч. 5). Нужен юридический ответ: хостинг в РФ или иная схема.
5. Внешнее хранилище для ежедневных бэкапов.
6. Кто будет админом. Роль выдаётся SQL-командой, её даст runbook.

## Решения контракта (фиксируются в T1)
- Неподтверждённые пользователи могут смотреть объявления и добавлять в избранное. Публиковать и редактировать объявления и писать сообщения нельзя: `403 EMAIL_NOT_VERIFIED`. Существующие пользователи при миграции считаются подтверждёнными.
- Снятое объявление (`status: 'archived'`) исчезает из каталога, поиска, «свежих» и «топа». По прямой ссылке и в избранном оно доступно с пометкой «Снято с публикации».
- Сессии: в токене только `{id, name, tokenVersion}`. Access живёт 15 минут, refresh 30 дней. `tokenVersion` увеличивается при сбросе и смене пароля, после чего все остальные сессии отзываются. Проверка версии идёт в refresh и при WS upgrade.
- Ошибки в формате `{code, message}`. Новые коды: `EMAIL_NOT_VERIFIED`, `INVALID_TOKEN`, `INVALID_PASSWORD`, `WRONG_PASSWORD`, `FORBIDDEN`, `LISTING_NOT_FOUND`, `TOO_MANY_REQUESTS`. Существующее поведение «403 → refresh» в клиенте не меняется.

---

## Этап 0. Подготовка (основная сессия)
**T0.**
- Удалить `docs/p0-progress.md`.
- В `CLAUDE.md` заменить ссылки на `docs/p0-progress.md` и `docs/p0-contract.md` на `docs/mvp-progress.md` и `docs/mvp-contract.md`.
- Добавить в `.gitignore` исключения `!docs/mvp-contract.md` и `!docs/mvp-progress.md`, чтобы контракт и журнал версионировались.
- Установить серверные зависимости одним владельцем: `nodemailer`, `@types/nodemailer`, `express-rate-limit`, `helmet`. Пользователь одобрил все три пакета; свой SMTP-клиент и самописные middleware не используем.
- Удалить `client/123.ts`.

После одобрения плана сразу выполняется только удаление `docs/p0-progress.md`, о котором вы просили явно. Остальное в T0 и дальше начинается только по вашей команде.

## Этап 1. Контракт (основная сессия, роль architect)
**T1.** Через skill `contract` написать `docs/mvp-contract.md`: эндпоинты, DTO, коды ошибок, миграции с фиксированными именами файлов, env, владение путями. Согласовать с вами до начала реализации.

Эндпоинты:

| Метод и путь | Доступ | Ответ |
| --- | --- | --- |
| `GET /api/health` | публично | `200 {status:'ok'}` / `503` |
| `POST /api/auth/signup` + поле `consent='true'` | гость | own DTO; email хранится в нижнем регистре; отправляется письмо подтверждения |
| `POST /api/auth/email/verify {token}` | публично | `200 {user}` / `400 INVALID_TOKEN` |
| `POST /api/auth/email/resend` | авторизован | `202` / `429` |
| `POST /api/auth/password/forgot {email}` | публично | всегда `202` / `429` |
| `POST /api/auth/password/reset {token,password}` | публично | `204` / `400 INVALID_TOKEN, INVALID_PASSWORD` |
| `PATCH /api/users/me/password {currentPassword,newPassword}` | авторизован | `200 {accessToken,user}` + новая cookie / `403 WRONG_PASSWORD` |
| `DELETE /api/users/me {password}` | авторизован | `204` + очистка cookie / `403 WRONG_PASSWORD` |
| `PATCH /api/listings/:id` (multipart, `removePhotoIds`) | владелец, подтверждён | `200 listing` / `400, 403, 404` |
| `PATCH /api/listings/:id/status {status}` | владелец или админ | `200 {id,status}` |
| `DELETE /api/listings/:id` | владелец или админ | `204` |

DTO:
- **Own user DTO:** добавляются `emailVerifiedAt: string | null` и `role: 'Admin' | 'User'`.
- **Публичные DTO:** `listing.user` = `{id, name}`; `like.User` = `{id, name, UserProfile{photo, about, age}}`; в диалогах нет email.
- **Listing:** добавляется `status`.

Удаляются `GET /api/users`, `POST /api/listings/filters` и `GET /api/listings`. Последний UI не вызывает; CI и деплой проверяли по нему живость сервера и переходят на `/api/health` (B2). `POST /api/listings` остаётся.

Env: `PUBLIC_URL`, `SUPPORT_EMAIL`, `SMTP_HOST/PORT/SECURE/USER/PASS/FROM`, `TRUST_PROXY_HOPS`. Клиент: `VITE_SUPPORT_EMAIL`.

---

## Этап 2. Волна 1 (параллельно, пересечений по файлам нет)

**B1 — Утечки данных и ограниченные выборки.** `backend` (Sonnet)
- Владение:
  - сервисы: `server/src/service/{listingService,likeService,userService}.ts`;
  - контроллеры и роуты: `controllers/{userController,listingController}.ts`, `router/{userRouter,listingRouter}.ts` (только удаление);
  - новая миграция `…-catalog-indexes.js`, тесты этих модулей.
- Сделать:
  - публичные атрибуты по контракту;
  - удалить `GET /api/users` и `POST /filters` (вместе с `getFilteredListings` и `getListingIdsByTags`);
  - удалить `GET /api/listings` (роут, `listingController.getListings`, `ListingService.getListings` и их тесты);
  - стабильная сортировка в `getTopListingsByLikes`;
  - миграция: дедупликация и `UNIQUE Likes(userId, listingId)`, индексы `Chats(senderId, receiverId, id)`, `Listings(userId)`, `Locations(listingId)`, `Locations(city)`, `ListingPhotos(listingId)`, `ListingTags(tagId, listingId)`.
- Готово, когда в ответах `/api/listings*`, `/api/likes/:id` и списке диалогов нет `email` и `phoneNumber`, тесты обновлены, `npm run typecheck`.

**B2 — Защита и эксплуатация сервера.** `backend` (Sonnet)
- Владение:
  - сервер: `server/src/{app,server}.ts`, `configs/*`, `ws/connection.ts`, новый `router/healthRouter.ts` с controller и service;
  - инфраструктура: `client/nginx.conf`, `compose*.yaml`, `Caddyfile`, `scripts/deploy-production.sh`, новый `scripts/backup.sh`, `.github/workflows/ci.yaml`;
  - тесты `apiFallback`, `webSocketUpgrade`, `chat` (в части connection).
- Сделать:
  - в `app.ts`: `helmet` без CSP, без `cors`, `trust proxy` из `TRUST_PROXY_HOPS`, лимиты тела, `morgan('combined')` в проде, глобальный error handler;
  - проверка env при старте, graceful shutdown (HTTP, WS, sequelize);
  - TTL токенов и `maxAge` cookie по контракту;
  - `/api/health`;
  - WS: heartbeat ping/pong и лимит частоты сообщений;
  - nginx: `X-Forwarded-For`, `Host`, `client_max_body_size 110m`;
  - deploy и CI проверяют `/api/health` вместо `GET /api/listings` (`ci.yaml` job `compose-integration`, `scripts/deploy-production.sh`); без этого удаление в B1 ломает CI;
  - в compose прокинуть новые env и добавить Mailpit для dev;
  - `backup.sh` (pg_dump + uploads) и инструкция по cron в `docs/production-deploy.md`.
- Готово, когда `/api/health` отдаёт 200, без секретов процесс не стартует, `npm test` проходит, `docker compose config` валиден.

**B4 — Почта: подтверждение email и сброс пароля.** `backend` (**Opus**: токены, гонки, перечисление email)
- Владение:
  - модели и миграция: `server/db/models/{user,emailtoken,index}.ts`, новая миграция `…-email-verification.js` (`Users.emailVerifiedAt` с backfill `= createdAt`, `Users.consentAt`, таблица `EmailTokens(userId, purpose, tokenHash, expiresAt, usedAt)`);
  - новые сервисы: `service/{mailService,emailTokenService}.ts`;
  - изменения: `service/{signupService,loginService,profileService}.ts`, `controllers/authController.ts`, `router/{authRouter,tokensRouter}.ts`;
  - middleware: `middlewares/{rateLimit,requireVerifiedEmail}.ts`.
- Сделать:
  - согласие при регистрации, email в нижнем регистре;
  - письмо подтверждения (токен на 24 ч);
  - эндпоинты verify и resend;
  - forgot и reset (токен на 1 ч, хранится sha256, одноразовый, ответ не раскрывает существование email);
  - `emailVerifiedAt` и `role` в own DTO;
  - rate limit на login, signup, refresh, forgot, resend, reset;
  - middleware `requireVerifiedEmail` (применяют B3 и B5).
- Готово, когда покрыты тестами: успешный verify и reset, повторное и просроченное использование токена, одинаковый ответ forgot для существующего и несуществующего email, 429.

**F1 — Готовность клиента к продакшену.** `frontend` (Sonnet)
- Владение:
  - `client/index.html`, `client/public/{robots.txt,vite.svg}`;
  - роутер: `src/app/router/router.tsx`, `src/shared/config/routes.ts` (только legal-маршруты);
  - новые страницы `src/pages/{error,legal}`, `src/widgets/footer`;
  - `console.log` в `entities/session/api/authService.ts:17` и `entities/listing/api/listingService.ts:48`.
- Сделать:
  - `errorElement` с кнопкой «Обновить» и автоперезагрузкой при ошибке загрузки чанка;
  - meta description и OG-теги, исправить тип favicon;
  - страницы `/privacy` и `/terms` с текстом-заглушкой для владельца, ссылки в футере;
  - убрать мусор.
- Готово, когда тест на падающий компонент показывает страницу ошибки и `npm run lint` проходит.

**F2 — Клиентский контракт данных.** `frontend` (Sonnet)
- Владение: `src/entities/listing/{api,model}` (без UI), `src/entities/like/model/likesModel.ts`, `src/app/store/http-reads.test.ts`.
- Сделать:
  - убрать `email` из `listing.user`;
  - удалить `getListings` и `getFilteredListings` и их тесты;
  - добавить `status: 'active' | 'archived'` в схему listing.
- Готово, когда `npx vitest run src/entities src/app/store` проходит.

## Этап 3. Волна 2 (после волны 1)

**B3 — Управление объявлениями и модерация.** `backend` (Sonnet). Зависит от B1 (те же файлы) и B4 (`requireVerifiedEmail`, роль).
- Владение:
  - сервисы: `service/{listingService,publishListingService}.ts`, новый `service/listingManagementService.ts`;
  - контроллер и роут: `controllers/listingController.ts`, `router/listingRouter.ts`;
  - модель и миграция: `db/models/listing.ts`, миграция `…-listing-status.js` (`status` + CHECK + индекс `(status, createdAt, id)`);
  - `docs/openapi.yaml` (часть про listings).
- Сделать:
  - PATCH, status и DELETE по контракту;
  - публичные выборки только по `active`;
  - `requireVerifiedEmail` на POST и PATCH;
  - админ определяется ролью из БД в сервисе;
  - фото: новые файлы с UUID-именами, удаление заменённых только после коммита, откат созданных при ошибке.
- Готово, когда покрыты тестами: 403 на чужое объявление, админ может снять и удалить, архивное объявление не попадает в каталог.

**B5 — Сессии и аккаунт.** `backend` (**Opus**: отзыв сессий и WS). Зависит от B4 (модель User, own DTO) и B2 (`ws/connection.ts`).
- Владение:
  - модель и миграция: `db/models/user.ts`, миграция `…-sessions-and-cascades.js` (`Users.tokenVersion`, `ON DELETE CASCADE` для `Chats.senderId/receiverId`, `Listings.userId`, `UserProfiles.userId`);
  - сессии: `utils/{generateTokens,getTokenUser}.ts`, `types/auth.ts`, `middlewares/verifyRefreshToken.ts`, `router/tokensRouter.ts`;
  - WS: `ws/{upgrade,connection}.ts`;
  - аккаунт: новые `service/{sessionService,accountService}.ts`, `controllers/userController.ts`, `router/userRouter.ts` (`/me` до `/:userId`);
  - `docs/openapi.yaml` (users и auth).
- Сделать:
  - `tokenVersion` в токене, проверка при refresh и WS upgrade;
  - проверка Origin при WS upgrade;
  - `EMAIL_NOT_VERIFIED` для `ADD_MESSAGE`;
  - смена пароля с новой парой токенов;
  - удаление аккаунта с подтверждением паролем и удалением файлов.
- Готово, когда покрыты тестами: старый refresh не работает после смены или сброса пароля, WS с чужим Origin получает 403, после удаления аккаунта не остаётся строк и файлов.

**F3 — Email-сценарии в UI.** `frontend` (Sonnet). Зависит от B4 и F1 (роутер).
- Владение:
  - сессия: `src/entities/session/{api,model}` (own DTO: `emailVerifiedAt`, `role`);
  - фичи: `src/features/sign-up` (чекбокс согласия со ссылками на `/privacy` и `/terms`), `src/features/sign-in` (ссылка «Забыли пароль?»);
  - новые страницы `src/pages/{verify-email,forgot-password,reset-password}`, баннер «Подтвердите email» с повторной отправкой в `src/widgets/header`;
  - маршруты в `routes.ts` и `router.tsx`.
- Сделать: обработать `EMAIL_NOT_VERIFIED` в публикации и чате с понятным текстом.
- Готово, когда есть тесты форм (ошибки, pending, успех) и `npm run lint` проходит.

**B6 — Заголовки безопасности страницы.** `backend` (Sonnet). Добавлено 2026-12-09, контракт R4. Не пересекается с B3, B5, F3 по файлам.
- Владение: `client/nginx.conf`, `helmet` и раздача `dist` в `server/src/app.ts`, новый `server/src/configs/csp.ts`, тест сверки CSP, раздел в `docs/production-deploy.md`.
- Express тоже отдаёт страницу (`express.static(dist)` и `app.get('/*')` при `npm start` без nginx): та же CSP-политика ставится только на эти ответы, политика задаётся один раз в `configs/csp.ts`, тест сервера сверяет её с `client/nginx.conf`.
- Сделать:
  - заголовки HSTS, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, COOP на HTML и статику в nginx, с учётом того, что `add_header` не наследуется во вложенные `location`;
  - CSP для HTML с явными источниками Яндекс Карт, сначала в режиме `Report-Only`.
- Готово, когда `curl -I` показывает заголовки на `/`, `/assets/*`, `/verify-email` и через nginx, и при `npm start` без nginx, а `visual-qa` подтверждает: карты работают, CSP-нарушений в консоли нет. После этого `Report-Only` заменяется боевым заголовком.

## Этап 4. Волна 3 (после волны 2)

**F4 — Управление объявлениями и модерация в UI.** `frontend` (Sonnet). Зависит от B3, F2, F3 (роль в сессии).
- Владение:
  - entity и форма: `src/entities/listing/api` (update, status, delete), `src/features/listing-create` (режим редактирования с существующими фото и `removePhotoIds`);
  - новые страницы: `src/pages/listing-edit`, маршрут `/listings/:id/edit`;
  - страница объявления: `src/pages/listing-details` (кнопки владельца и админа, бейдж «Снято с публикации», «Пожаловаться» через `mailto:VITE_SUPPORT_EMAIL`);
  - профиль: `src/pages/profile/ui/profile-listings-section` (действия по своим объявлениям).
- Сделать: удаление через диалог подтверждения.
- Готово, когда покрыты тестами: видимость кнопок для владельца, админа и гостя; редактирование, снятие и удаление обновляют список.

**F5 — Настройки аккаунта.** `frontend` (Sonnet). Зависит от B5 и F3. Параллельно с F4, файлы не пересекаются.
- Владение: `src/features/{change-password,delete-account}` (новые), `src/pages/profile/ui/profile-edit-route`.
- Сделать:
  - смена пароля с подменой токена в store;
  - удаление аккаунта с вводом пароля, затем выход и переход на главную.
- Готово, когда покрыты тестами ошибки `WRONG_PASSWORD` и успешные сценарии.

## Этап 5. Проверка и приёмка
1. **Полные проверки через skill `verify`, по одному владельцу на пакет (основная сессия):**
   - сервер: `cd server && npm run typecheck && npm test`;
   - клиент: `cd client && npm test && npm run lint && npm run build && npm run check:bundle`.
2. **`reviewer` (Opus)** на общем diff против `docs/mvp-contract.md` и ARCH.md. Замечания возвращаются владельцу задачи.
3. **E2E (основная сессия)** в отдельной БД через `docker compose` + Mailpit:
   - регистрация с согласием, письмо и подтверждение;
   - публикация, редактирование, снятие, удаление;
   - админ снимает чужое объявление;
   - forgot и reset, старая сессия разлогинивается;
   - смена пароля, удаление аккаунта;
   - чат и запрет сообщений для неподтверждённого пользователя;
   - в публичных ответах нет email и телефона;
   - `/api/health`, 429 на 11-й попытке входа.
4. **`visual-qa` (Sonnet)** проверяет новые экраны на ширинах 375, 768 и 1280: подтверждение email, forgot и reset, редактирование объявления, действия владельца и админа, настройки аккаунта, страница ошибки, legal-страницы.
5. Журнал `docs/mvp-progress.md` ведётся через skill `journal` и обновляется после каждой волны. Коммит `type: summary` после каждой волны, только с вашего разрешения.

## После запуска (не входит в MVP)
Email-уведомления о новых сообщениях, счётчики непрочитанных, система жалоб и блокировок, очередь модерации, `401` вместо `403` для истёкшего токена, карта в поиске, аналитика, Sentry.
