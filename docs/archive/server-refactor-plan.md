# Рефакторинг архитектуры сервера (`server/`) — поэтапный план с задачами

## Context

Статус: выполнен полностью (этапы 0–7, 2026-12-16); журнал — `docs/archive/server-refactor-progress.md`. Исходная формулировка: план согласован (2026-12-16). Каждая задача рассчитана на то, чтобы её
можно было поручить исполнителю (например, субагенту `backend`) без додумывания. Прогресс вести в
`docs/server-refactor-progress.md`.

Что сейчас мешает (по состоянию кода на коммите `c18cc69`):

1. **Нет composition root.** Каждый модуль делает `export = new X(deps)`, импортируя чужие экземпляры.
   Тесты подменяют зависимости через `vm.runInNewContext` с белым списком `require` по относительным
   путям и создают классы через `new exported.constructor(...)`. Любой новый `import` ломает тесты.
2. **Обработка ошибок размазана по контроллерам:** свои allowlist'ы (`EXPECTED_MANAGEMENT_ERRORS`,
   `sendError` в `authController.ts` и `accountController.ts`), скопированная логика «expected или 5xx»
   (`createListing`, `signup`, `patchUser`), разные формы ответов (`{code,message}`, `{error}`,
   `{message:'server error'}`). **Нарушение ARCH.md:** `likeController.ts:18,35,46` отдаёт `error.message` в 500.
3. **Валидация разбросана:** `parseListingId` (listingController), `isValidId` (userController), отдельная
   проверка в `getListingById`, без проверки в `likeController`; парсеры пагинации и тела объявления
   живут внутри сервисов.
4. **Дублирование работы с файлами/изображениями** в `signupService`, `profileService`,
   `publishListingService`, `listingManagementService`, `accountService`; `ListingManagementService`
   вызывает «внутренности» `PublishListingService` (`parseListing`, `convertPhotos`, `saveListingPhotos`,
   `getPhotoDirectory`, `validateTagIds`, `getPublishedListing`).
5. **`ListingService` (382 строки) смешивает** пагинацию, курсоры, построение Sequelize-запросов и фильтров.
   Проверки «владелец/админ» inline в `ListingManagementService`.
6. **`ws/connection.ts` (295 строк) — модуль с глобальным состоянием:** реестр соединений, кэш отзывов,
   rate limit, heartbeat и `if/else` по экшенам; подписка на `sessionService` — побочный эффект импорта.
7. `process.env` и `require('dotenv').config()` читаются в middleware/утилитах/ws.

## Выбранные паттерны (кратко)

| Паттерн | Где | Этап |
|---|---|---|
| Composition Root + ручной Constructor DI, фабрики middleware/роутеров | `src/container.ts`, все модули | 1 |
| Typed Config object | `configs/env.ts → loadConfig` | 1 |
| Centralized error handling (async wrapper) | `utils/asyncHandler.ts`, контроллеры | 2 |
| Parse-don't-validate (чистые парсеры входа) | `src/validation/*` | 3 |
| Adapter (ImageProcessor, PhotoStorage) + Unit of Work для файлов (FileChangeSet) | `src/service/*` | 4 |
| Repository + Query helpers, Policy (авторизация) | `src/repositories/listingRepository.ts`, `listingAccessPolicy.ts` | 5 |
| Command (handler map), Registry, вынесенный кэш отзывов | `src/ws/*` | 6 |

Сознательно **не делаем**: переход на NestJS/полный Hexagonal, перенос в вертикальные `modules/*`,
EventBus, логгер (pino), zod, response-мапперы объявлений (меняют JSON для клиента — отдельная задача).

---

## Общие правила для исполнителя (действуют в каждой задаче)

- Работать из `server/`. Перед стартом этапа: ветка от `dev` с именем из этапа; в конце — один коммит
  на задачу, сообщение одной строкой `refactor: <что сделано>` (без тела и трейлеров), PR на этап.
- **Поведение HTTP/WS не меняется**, кроме пунктов в разделе «Изменения поведения» конкретного этапа.
  Статусы, коды, тексты сообщений (включая русские в WS), заголовки, порядок middleware — прежние.
- Стиль: 2 пробела, одинарные кавычки, `;`, trailing commas, **фигурные скобки у каждого if/else**.
  Сервисы и контроллеры — PascalCase-классы; зависимости — `private readonly` параметры конструктора;
  хендлеры контроллеров — стрелочные поля класса. Модуль экспортирует через `export =`.
- Импорты: CommonJS-стиль `import X = require('...')`. Если импорт используется **только в типах**
  (`typeof db.User`, `ListingService` как тип), TypeScript его вырезает — так и задумано (нет рантайм-циклов).
- Не читать и не печатать `.env*`; не запускать `npm run db`.
- Тесты: `tests/*.test.js`, CommonJS, импорт из `../build/...`, раннер `node --test`. Новые тесты — туда же.
- Нельзя удалять тест-кейсы и ослаблять проверки. Число кейсов `test(` не уменьшается:
  `grep -c "^test(" tests/*.test.js | awk -F: '{s+=$2} END {print s}'` до и после.
- Проверки после каждой задачи: `npm run typecheck && npm test` — оба зелёные.
- `docs/openapi.yaml` обновлять, если меняется HTTP-контракт; `server/ARCH.md` — если меняется описанная архитектура.
- Журнал: `docs/server-refactor-progress.md` (формат как `docs/mvp-progress.md`) — после каждой задачи:
  ветка, коммит, что сделано, какие проверки прошли, что осталось.

### Исполнители (по `CLAUDE.md`)

| Этап | Агент / модель | Зависит от |
|---|---|---|
| 0 Базовая линия | main session | — |
| 1 Composition root | `backend`, **opus** (связанные изменения во всех модулях) | 0 |
| 2 Ошибки | контракт — main session; код — `backend` (sonnet) | 1 |
| 3 Валидация | `backend` (sonnet) | 2 |
| 4 Файлы и изображения | `backend` (sonnet) | 3 |
| 5 Объявления: репозиторий и политика | `backend` (sonnet) | 4 |
| 6 WebSocket | `backend`, **opus** (гонки отзыва сессий) | 1 (можно параллельно с 3–5 в worktree; конфликт только в `src/container.ts`) |
| 7 Документация | main session | 1–6 |

После каждого этапа — `reviewer` на diff этапа против этого плана, контракта и `server/ARCH.md`.

---

## Этап 0. Базовая линия (main session)

**0.1.** `cd server && npm run typecheck && npm test`; записать в журнал число `# pass` и число кейсов `test(`.
Если что-то красное до начала — остановиться и сообщить пользователю.

---

## Этап 1. Composition root и экспорт классов (без изменения поведения)

Ветка: `refactor/server-composition-root`. Цель: модули экспортируют классы/фабрики, все экземпляры
создаются в одном месте `src/container.ts`; тесты конструируют классы напрямую.

### 1.1 Конфиг
- `src/configs/env.ts`: добавить
  ```ts
  interface AppConfig {
    accessTokenSecret: string;
    refreshTokenSecret: string;
    publicUrl: string | undefined; // env.PUBLIC_URL?.trim() || undefined
    trustProxyHops: number;        // Number(env.TRUST_PROXY_HOPS ?? 0); не целое → 0
    isProduction: boolean;         // env.NODE_ENV === 'production'
    port: string | number;         // env.PORT || 3000
  }
  function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig
  ```
  Экспорт: `export = { getMissingEnv, assertEnv, loadConfig }` и тип `AppConfig` (через
  `namespace`-слияние или отдельный `src/types/config.ts` с `export interface AppConfig` — выбрать второй).
- `cookiesConfig.ts`, `jwtConfig.ts`, `tokenTtl.ts`, `csp.ts` — **не трогать**.
- Тест в `tests/env.test.js`: `loadConfig` для `TRUST_PROXY_HOPS` `'2'`→2, `'abc'`→0, отсутствует→0;
  `PUBLIC_URL` `'  '`→`undefined`; `PORT` отсутствует→3000; `NODE_ENV='production'`→`isProduction: true`.

### 1.2 Генерация токенов
- `src/utils/generateTokens.ts` → `function createTokenGenerator(secrets: { accessTokenSecret: string; refreshTokenSecret: string })`,
  возвращает `(payload: AuthPayload) => { accessToken, refreshToken }` с тем же `jwt.sign` и `jwtConfig`.
  `export = createTokenGenerator`. Тип `type GenerateTokens = ReturnType<typeof createTokenGenerator>` положить
  в `src/types/auth.ts`. Удалить `require('dotenv').config()`.
- `SessionService`: тип параметра `generateTokens` → `GenerateTokens`.

### 1.3 Сервисы экспортируют классы
Файлы (17): `accountService, chatService, emailAuthService, emailTokenService, healthService, likeService,
listingManagementService, listingService, loginService, mailService, ownUserService, passwordService,
profileService, publishListingService, sessionService, signupService, userService`.

Для каждого:
1. Последнюю строку `export = new X(args)` / `const x = new X(args); export = x;` заменить на `export = X;`.
   **Аргументы конструктора записать** — они переезжают в контейнер (1.7) один-в-один.
2. Удалить деструктуризацию `const { User, ... } = db;` и `const { sequelize, ... } = db;`, если значения
   использовались только для `new X(...)`. `import db = require('../../db/models')` оставить для типов.
3. Импорты других сервисов переименовать в имя класса и использовать как тип:
   `import OwnUserService = require('./ownUserService');` … `private readonly ownUserService: OwnUserService`;
   `typeof xInstance` → `X`; `Pick<typeof xInstance, 'm'>` → `Pick<X, 'm'>`.
4. `mailService.ts`: в контейнер переезжают оба аргумента: `(options) => nodemailer.createTransport(options)` и `process.env`.
5. Значимые рантайм-импорты (`sequelize` для `Op`, `bcrypt`, `fs/promises`, `sharp`, `crypto`, `AppError`) не трогать.

### 1.4 Контроллеры экспортируют классы
Файлы: `accountController, authController, healthController, likeController, listingController,
sessionController, userController`. Тот же приём: `export = XController;`, типы зависимостей — классы сервисов.
`cookiesConfig`, `errorDetails` остаются обычными импортами.

### 1.5 Middleware → фабрики
- `verifyAccessToken.ts` → `function createVerifyAccessToken(accessTokenSecret: string)` возвращает прежний
  middleware **с прежним ответом** `res.status(403).send('Invalid access token')` и `console.log('Invalid access token')`.
  Добавить комментарий: клиент (`client/src/shared/api/client.ts`) обновляет токен только на 403 **без `code`** —
  этот ответ менять нельзя. `export = createVerifyAccessToken`. Убрать `dotenv`.
- `verifyRefreshToken.ts` → `createVerifyRefreshToken(refreshTokenSecret: string)`, поведение прежнее (401, clearCookie). Убрать `dotenv`.
- `requireVerifiedEmail.ts` → `export = createRequireVerifiedEmail` (экземпляр по умолчанию удалить),
  тип параметра `Pick<OwnUserService, 'isEmailVerified'>`.
- `rateLimit.ts` → `export = createRateLimiters` (экземпляр удалить). Контейнер вызывает **ровно один раз**
  (каждый вызов создаёт новые in-memory хранилища).
- `handleUpload.ts`, `getImage.ts` — без изменений (без состояния).

### 1.6 Роутеры, WebSocket, app → фабрики
- Роутеры: `createHealthRouter({ healthController })`, `createListingRouter({ listingController, verifyAccessToken, requireVerifiedEmail })`,
  `createUserRouter({ userController, accountController, verifyAccessToken, rateLimiters })`,
  `createTokensRouter({ sessionController, verifyRefreshToken, rateLimiters })`,
  `createAuthRouter({ authController, verifyAccessToken, rateLimiters })`, `createLikeRouter({ likeController, verifyAccessToken })`.
  `handleUpload` импортируется напрямую. **Пути, методы и порядок middleware — байт-в-байт как сейчас**
  (включая комментарий «`/me/*` must stay ahead of the `/:userId` routes»). Типы middleware — `ReturnType<typeof createVerifyAccessToken>` и т.п.
- `ws/wsServer.ts` → `createWsServer()` возвращает `new WebSocketServer({ clientTracking: false, noServer: true })`.
- `ws/upgrade.ts` → `createUpgradeHandler(deps: { wsServer: WebSocketServer; sessionService: Pick<SessionService, 'isSessionCurrent'>; refreshTokenSecret: string; publicUrl: string | undefined })`.
  Флаги `hasWarnedMissingPublicUrl/hasWarnedInvalidPublicUrl` — внутрь замыкания. Логика проверки Origin, cookie, версии,
  коды отказа 404/403/401/500 — без изменений. Убрать `dotenv`.
- `ws/connection.ts` → `createChatConnections(deps: { chatService: ChatService; ownUserService: Pick<OwnUserService, 'isEmailVerified'> })`,
  возвращает `{ connect, closeAll, closeUserConnections }`. Модульные `connections` и `revocations` переносятся
  **внутрь** фабрики; константы остаются на уровне модуля. Строку `sessionService.onSessionsRevoked(closeUserConnections)` удалить
  (подписка — в контейнере). Остальной код без изменений (детальная разборка — этап 6).
- `app.ts` → `function createApp(deps: { config: Pick<AppConfig, 'trustProxyHops' | 'isProduction'>; routers: { health; listings; users; tokens; auth; likes: express.Router }; upgrade: (request, socket, head) => unknown; wsServer: WebSocketServer; chatConnections: { connect: ... } }): http.Server`.
  Тело прежнее; `process.env.TRUST_PROXY_HOPS` → `config.trustProxyHops`, `process.env.NODE_ENV === 'production'` → `config.isProduction`;
  `server.on('upgrade', deps.upgrade)`, `deps.wsServer.on('connection', deps.chatConnections.connect)`. `export = createApp`.

### 1.7 Контейнер и точка входа
- Новый `src/container.ts`: `function createContainer(config: AppConfig)`; импортирует `db`, `bcrypt`, `crypto`,
  `fs/promises`, `nodemailer` и все классы/фабрики. Порядок создания (аргументы — из шага 1.3):
  `tokenGenerator → ownUserService → sessionService(User, ownUserService, tokenGenerator) → passwordService(User, bcrypt, sessionService)
  → emailTokenService(EmailToken, crypto) → mailService(...) → emailAuthService(sequelize, User, emailTokenService, mailService, passwordService)
  → signupService → loginService → accountService(..., fs) → profileService → userService → likeService → listingService
  → publishListingService → listingManagementService(..., fs) → chatService → healthService(sequelize)`;
  затем контроллеры, middleware (`createVerifyAccessToken(config.accessTokenSecret)`, `createVerifyRefreshToken(config.refreshTokenSecret)`,
  `createRequireVerifiedEmail(ownUserService)`, `createRateLimiters()`), роутеры, `wsServer`, `chatConnections`,
  `upgrade`, подписка `sessionService.onSessionsRevoked(chatConnections.closeUserConnections)`, `server = createApp(...)`.
  Возвращает `{ server, wsServer, chatConnections, sequelize: db.sequelize }`.
- `src/server.ts`: после блока `dotenv.config(); assertEnv()` (порядок важен: `db/models` читает env при импорте)
  `import createContainer = require('./container')`; `const config = envConfig.loadConfig();`
  `const { server, wsServer, chatConnections, sequelize } = createContainer(config);` и прежняя логика
  `listen(config.port)` / graceful shutdown через эти объекты.

### 1.8 Миграция тестов
- `new exported.constructor(...)` → `new exported(...)` (экспорт теперь сам класс).
- В `vm`-загрузчиках убрать из карт зависимостей пути, которые модуль больше не `require`-ит, и добавить новые
  (проверка `assert.ok(name in dependencies, name)` подскажет). Где модуль больше не тянет `db/models` и чужие
  сервисы, допустимо заменить `vm` на обычный `require('../build/...')` — по желанию, не обязательно.
- `tokenMiddleware.test.js`: вместо `process.env.*_SECRET` создавать middleware фабриками с тестовым секретом.
- `webSocketUpgrade.test.js`: `createUpgradeHandler({ wsServer: createWsServer(), sessionService: <фейк>, refreshTokenSecret, publicUrl })`
  вместо подмены env и синглтона.
- `authMiddlewares.test.js`, `tokenRefresh.test.js` (generateTokens), `listingRoutes.test.js` (роутеры с фейковыми
  контроллерами/middleware), `apiFallback.test.js` и `csp.test.js` (новый список импортов `app.js`, вызов `createApp` с фейками), `chat.test.js`
  (`createChatConnections` с фейками) — привести к фабрикам.

**Готово, когда:**
- `npm run typecheck && npm test` зелёные, число кейсов не меньше базового.
- `grep -l "db/models" build/src/service/*.js build/src/controllers/*.js build/src/middlewares/*.js build/src/router/*.js build/src/ws/*.js` — пусто.
- `grep -rn "process.env\|dotenv" src --include=*.ts` — только в `server.ts`, `configs/env.ts`, `configs/cookiesConfig.ts`, `container.ts` (mailService env).
- Ручная проверка: `npm run dev` поднимается; `curl -s localhost:3000/api/health` → `{"status":"ok"}`; клиент (`cd client && npm run dev`) — логин, каталог, чат в двух вкладках работают.
- В `server/ARCH.md` раздел «Dependencies and Structure» переписан: модули экспортируют классы/фабрики, экземпляры создаёт только `src/container.ts`.

---

## Этап 2. Единая обработка ошибок HTTP

Ветка: `refactor/server-error-handling`.

### 2.0 Контракт (main session, до кода)
Создать `docs/error-shape-contract.md` (по образцу `docs/mvp-contract.md`) и согласовать с пользователем.

**Изменения поведения** (только они):

| Маршрут | Было | Станет |
|---|---|---|
| `GET /api/likes/:id` 500 | `{error: <error.message>}` | `{code:'LIKES_LOAD_FAILED', message:'Cannot load likes'}` |
| `POST /api/likes/:id` 500 | `{error: <error.message>}` | `{code:'LIKE_CREATE_FAILED', message:'Cannot like listing'}` |
| `DELETE /api/likes/:id` 500 | `{error: <error.message>}` | `{code:'LIKE_DELETE_FAILED', message:'Cannot remove like'}` |
| `GET /api/listings/tags` 400 (query не строка) | `{error:'query must be a string'}` | `{code:'INVALID_TAG_QUERY', message:'Query must be a string'}` |
| `GET /api/listings/tags` 500 | `{error:'Ошибка при поиске тегов'}` | `{code:'TAGS_SEARCH_FAILED', message:'Cannot search tags'}` |
| `GET /api/listings/liked` 500 | `{error:'Ошибка при получении избранных объявлений'}` | `{code:'LIKED_LISTINGS_LOAD_FAILED', message:'Cannot load liked listings'}` |
| `GET /api/listings/top` 500 | `{error:'Ошибка при получении топ-объявлений'}` | `{code:'TOP_LISTINGS_LOAD_FAILED', message:'Cannot load top listings'}` |
| `GET /api/listings/:id` 500 | `{message:'server error'}` | `{code:'LISTING_LOAD_FAILED', message:'Cannot load listing'}` |

Новое правило: любой `AppError` со статусом 4xx, брошенный сервисом, публичен (отдаётся как есть).
Аудит показал, что все `AppError` 4xx, достижимые из каждого хендлера, уже есть в его allowlist'е — для текущего кода
это правило ничего не меняет. Клиент поле `error` не читает (`grep` по `client/src`) — фронтенд-правок не нужно.

**Не меняется:** 403 текстом из `verifyAccessToken` (клиентский refresh), 401 из `verifyRefreshToken`, 503 health,
`logout`, `SESSION_REVOKED` с очисткой cookie в `SessionController.refresh`, финальный handler в `app.ts`.

### 2.1 Обёртка
- `src/utils/sendHttpError.ts`:
  ```ts
  interface ErrorFallback { code: string; message: string; log: string }
  function sendHttpError(res: Response, error: unknown, fallback: ErrorFallback): void
  ```
  Логика: если `res.headersSent` → `console.error(fallback.log, error)` и выход. Если `error instanceof AppError`
  и `400 <= status < 500` → `res.status(error.status).json({ code: error.code, message: error.message })` (без лога).
  Иначе `console.error(fallback.log, error)`; статус = `error.status`, если это `AppError` с `500 <= status < 600`, иначе 500;
  тело `{ code: fallback.code, message: fallback.message }`.
- `src/utils/asyncHandler.ts`:
  ```ts
  function asyncHandler<Res extends Response>(
    handler: (req: Request, res: Res) => unknown,
    fallback: ErrorFallback,
  ): (req: Request, res: Res) => Promise<void>
  ```
  вызывает `await handler(req, res)`, при исключении — `sendHttpError(res, error, fallback)`.
- Тест `tests/asyncHandler.test.js`: AppError 404 → статус и тело как есть, без лога; AppError 503 → 503 и fallback-тело;
  обычный `Error('secret')` → 500, fallback-тело, `secret` нет в ответе, есть в логе; строка/`undefined` → 500; `headersSent` → только лог.

### 2.2 Применение в контроллерах
Каждый хендлер становится `name = asyncHandler(async (req, res) => { ... }, { code, message, log })`; внутренние `try/catch`,
`sendError`, `sendManagementError`, `EXPECTED_MANAGEMENT_ERRORS`, проверки `isExpectedError` удаляются; неиспользуемый
`errorDetails` — убрать из импорта. Fallback'и:

| Контроллер.хендлер | code / message / log |
|---|---|
| auth.login | `LOGIN_FAILED` / `Cannot log in user` / `Cannot log in user:` |
| auth.signup | `SIGNUP_FAILED` / `Cannot sign up user` / `Cannot sign up user:` |
| auth.verifyEmail | `EMAIL_VERIFICATION_FAILED` / `Cannot verify email` / `Cannot verify email:` |
| auth.resendVerification | `VERIFICATION_RESEND_FAILED` / `Cannot send verification email` / `Cannot resend verification email:` |
| auth.forgotPassword | `PASSWORD_RESET_REQUEST_FAILED` / `Cannot request password reset` / `Cannot request password reset:` |
| auth.resetPassword | `PASSWORD_RESET_FAILED` / `Cannot reset password` / `Cannot reset password:` |
| account.changePassword | `PASSWORD_CHANGE_FAILED` / `Cannot change password` / `Cannot change password:` |
| account.deleteAccount | `ACCOUNT_DELETE_FAILED` / `Cannot delete account` / `Cannot delete account:` |
| user.getReceiverUsers | `CONVERSATIONS_LOAD_FAILED` / `Cannot load conversations` / `Cannot load conversations:` |
| user.getSummary | `USER_LOAD_FAILED` / `Cannot load user` / `Cannot load user:` |
| user.patchUser | `PROFILE_UPDATE_FAILED` / `Cannot update profile` / `Cannot update profile:` |
| listing.updateListing | `LISTING_UPDATE_FAILED` / `Cannot update listing` / `Cannot update listing:` |
| listing.updateListingStatus | `LISTING_STATUS_UPDATE_FAILED` / `Cannot update listing status` / `Cannot update listing status:` |
| listing.deleteListing | `LISTING_DELETE_FAILED` / `Cannot delete listing` / `Cannot delete listing:` |
| listing.getListingById | `LISTING_LOAD_FAILED` / `Cannot load listing` / `Cannot load listing:` |
| listing.getMine | `OWN_LISTINGS_LOAD_FAILED` / `Cannot load own listings` / `Cannot load own listings:` |
| listing.createListing | `LISTING_PUBLISH_FAILED` / `Cannot publish listing` / `Cannot publish listing:` |
| listing.getFilteredListingsPage | `FILTERED_LISTINGS_LOAD_FAILED` / `Cannot load filtered listings` / `Cannot load filtered listings:` |
| listing.getFreshListings | `FRESH_LISTINGS_LOAD_FAILED` / `Cannot load fresh listings` / `Cannot load fresh listings:` |
| listing.getTagsBySearch | `TAGS_SEARCH_FAILED` / `Cannot search tags` / `Cannot search tags:` |
| listing.likedListingsHandler | `LIKED_LISTINGS_LOAD_FAILED` / `Cannot load liked listings` / `Cannot load liked listings:` |
| listing.getTopListingsByLikes | `TOP_LISTINGS_LOAD_FAILED` / `Cannot load top listings` / `Cannot load top listings:` |
| like.getLikes / setLike / deleteLike | `LIKES_LOAD_FAILED` / `LIKE_CREATE_FAILED` / `LIKE_DELETE_FAILED` (сообщения из 2.0, log = сообщение + `:`) |

Ранние ответы до try (404 `LISTING_NOT_FOUND` при невалидном id, 403/404 в `userController`, 400 tags) заменить на
`throw new AppError(...)` с теми же статусом/кодом/сообщением (для tags — `INVALID_TAG_QUERY`). Пустые try/catch
`getTagsLikeStr` и `getTopListingsByLikes` в `listingService.ts`, которые только логируют и пробрасывают, удалить.
**Исключения (оставить как есть):** `SessionController.refresh`, `HealthController.getHealth`, `AuthController.logout`.

### 2.3 Документы
- `docs/openapi.yaml`: в схемах ответов маршрутов из 2.0 заменить `error:` на общий `{code, message}` (переиспользовать
  существующую схему ошибки); добавить 400 `INVALID_TAG_QUERY` для `/listings/tags`.
- `server/ARCH.md`, раздел «Error Handling»: убрать требование allowlist'ов в контроллере; описать `asyncHandler`/`sendHttpError`
  и правило «AppError 4xx публичен, всё остальное — 500 с кодом маршрута и логом».

**Готово, когда:** typecheck/test зелёные; тесты контроллеров проверяют новые коды; `grep -rn "error:" src/controllers` пусто;
`grep -rn "errorDetails(error).message" src/controllers` пусто; ручная проверка
`curl -s 'localhost:3000/api/listings/tags?query[]=a'` → 400 `INVALID_TAG_QUERY`; клиентские `npm test` и `npm run build` зелёные.

---

## Этап 3. Слой валидации входа

Ветка: `refactor/server-validation`. Только чистые функции; middleware `validate` и zod не вводим.

### 3.1 Идентификаторы
- `src/validation/ids.ts`: `parseResourceId(value: unknown): number | null` — строка `/^[1-9]\d*$/`, `Number.isSafeInteger`,
  `≤ 2 ** 31 - 1`, иначе `null` (логика текущего `parseListingId`).
- Применить: `listingController` (все `:listingId`, включая `getListingById`), `userController` (вместо `isValidId`,
  сравнение `parsed !== res.locals.user.id`), `likeController` (новое). `LikeService` методы принимают `listingId: number`.
- **Изменения поведения** (добавить в `docs/error-shape-contract.md`, раздел «Этап 3», согласовать):
  `/api/likes/:id` с невалидным id (GET/POST/DELETE) → 404 `LISTING_NOT_FOUND` (раньше 500 или `200 {listingId:null}`);
  `/api/listings/:id` и `/api/users/:id*` с id > 2147483647 → 404/403 вместо 500 БД; `getListingById` перестаёт принимать `'1.0'`/`'01'`.
- Тест `tests/validation.test.js` на `parseResourceId`: `'1'`, `'2147483647'` → число; `'0'`, `'01'`, `'1.0'`, `'2147483648'`, `''`, `1`, `['1']`, `undefined` → `null`.

### 3.2 Пагинация
- `src/validation/pagination.ts`: перенести **без изменений** из `listingService.ts` `invalidPagination`, `parsePageValue`,
  `ISO_DATE`, `encodeCursor`, `decodeCursor`; `export = { invalidPagination, parsePageValue, encodeCursor, decodeCursor }`.
  `listingService.ts` импортирует их. `listingPagination.test.js` должен пройти без правок логики.

### 3.3 Тело объявления
- `src/validation/listingInput.ts`: перенести без изменений из `publishListingService.ts` `MAX_POSTGRES_INTEGER`, `ListingValues`,
  `invalid`, `parseText`, `parsePositiveInteger`, тело метода `parseListing` как функцию `parseListingInput(body)`;
  из `listingManagementService.ts` — `parseRemovePhotoIds` как функцию. Методы `parseListing`/`parseRemovePhotoIds`
  у сервисов удалить, вызовы заменить функциями; тесты, вызывающие эти методы (`grep -rn "parseListing\|parseRemovePhotoIds" tests`),
  перевести на импорт из `../build/src/validation/listingInput`.

**Готово, когда:** typecheck/test зелёные; `grep -rn "parseListingId\|isValidId" src` пусто; openapi отражает 404 для likes;
`server/ARCH.md` упоминает `src/validation/` (чистые парсеры; вызываются контроллерами для параметров пути и сервисами для тел).

---

## Этап 4. Изображения и файлы

Ветка: `refactor/server-files`.

### 4.1 Адаптеры
- `src/service/imageProcessor.ts`: `class ImageProcessor { constructor(private readonly sharpModule: typeof sharp) {} toWebp(buffer: Buffer): Promise<Buffer> }`
  (`this.sharpModule(buffer).webp().toBuffer()`). Ошибки не перехватывает.
- `src/service/photoStorage.ts`: `class PhotoStorage { constructor(private readonly fileSystem: Pick<typeof fs, 'mkdir' | 'writeFile' | 'rm'>, private readonly createId: () => string = randomUUID) }`, методы:
  - `listingDirectory(listingId)` → `./public/images/listings/listing-${listingId}`; `userDirectory(userId)` → `./public/images/users/user-${userId}`;
  - `async writeListingPhoto(listingId, image)` → `{ filePath, url }`, имя `${createId()}.webp`, `mkdir recursive` перед записью;
  - `async writeUserPhoto(userId, image, fileName = \`${this.createId()}.webp\`)` → `{ filePath, url }`;
  - `listingPhotoFilePath(listingId, url)` — логика `getPhotoFilePath` из `listingManagementService.ts` без изменений;
  - `userPhotoFilePath(userId, url)` — регэксп из `profileService.removePreviousPhoto`, возвращает `./public${url}` или `null`;
  - `remove(path, recursive = false)` → `fileSystem.rm(path, { recursive, force: true })` (ошибки пробрасывает).
- `src/service/fileChangeSet.ts`: `class FileChangeSet { constructor(private readonly storage: Pick<PhotoStorage, 'remove'>, private readonly messages: { rollback: string; commit: string }, private readonly logger: Pick<Console, 'error'> = console) }`:
  `trackCreated(path, recursive = false)`, `removeAfterCommit(path, recursive = false)`, `async rollback()` (удаляет созданное
  по очереди, каждую ошибку логирует `logger.error(messages.rollback, error)`, сам не бросает), `async commit()` (то же для
  отложенных удалений с `messages.commit`).
  Шаблон использования в сервисе:
  ```ts
  const files = new FileChangeSet(this.photoStorage, { rollback: '...', commit: '...' });
  let result;
  try {
    result = await this.sequelize.transaction(async (transaction) => { /* files.trackCreated / removeAfterCommit */ });
  } catch (error) {
    await files.rollback();
    throw error;
  }
  await files.commit();
  return result;
  ```
- `src/service/listingPhotoService.ts`: `class ListingPhotoService(listingPhoto model, photoStorage, imageProcessor)`:
  `prepare(files, { required: boolean })` — логика `preparePhotos`+`convertPhotos` (MIME, 10 МБ, `Add 1–10 photos`, `Invalid photo`,
  `Cannot decode photo`; при `required: false` — без проверки минимума, но максимум 10 и сообщение `Add 1–10 photos` как в `updateListing`);
  `async saveAll(listingId, images, transaction, files: FileChangeSet)` — логика `saveListingPhotos` (каждый файл через
  `writeListingPhoto`, `trackCreated` **до** записи, `listingPhoto.create` в транзакции).
- Тест `tests/files.test.js`: `FileChangeSet` (rollback удаляет только созданное, commit — только отложенное, ошибки логируются и не бросаются),
  `PhotoStorage.listingPhotoFilePath`/`userPhotoFilePath` (`..`, чужой префикс, вложенный путь → `null`).

### 4.2 Применение (сохранить точные сообщения логов)
| Сервис | Создание | Откат (`rollback`-сообщение) | После коммита (`commit`-сообщение) |
|---|---|---|---|
| publishListing | `listingPhotoService.saveAll`; `trackCreated(listingDirectory(id), true)` сразу после создания листинга | `Cannot remove listing photos after rollback:` | — |
| listingManagement.updateListing | `listingPhotoService.saveAll` | `Cannot remove listing photo file:` | удалённые фото: `removeAfterCommit(listingPhotoFilePath(...))`, сообщение `Cannot remove listing photo file:` |
| listingManagement.deleteListing | — | — | `removeAfterCommit(listingDirectory(id), true)`, `Cannot remove listing photos after delete:` |
| signup | `writeUserPhoto(id, image, \`user-${id}.webp\`)` + `trackCreated` | `Cannot remove signup photo after rollback:` | — |
| profile.editProfile | `writeUserPhoto(id, image)` + `trackCreated` | `Cannot remove profile photo after rollback:` | прежнее фото: `userPhotoFilePath` → `removeAfterCommit`, `Cannot remove previous profile photo:` |
| account.deleteAccount | — | — | каталоги пользователя и его объявлений, recursive, `Cannot remove account files:`; `notifySessionsRevoked` вызывать **до** `commit()`, как сейчас |

Прямые `sharp`/`fs` в этих сервисах заменить на `imageProcessor`/`photoStorage`; каждый вызов `toWebp` обернуть в тот же
`try/catch` с тем же `AppError`, что сейчас (signup → `INVALID_PHOTO`, profile → `INVALID_PROFILE_DATA` и лимит 5 МБ до конвертации).
Параметры конструкторов `fileSystem: Pick<typeof fs, 'rm'>` заменить на `photoStorage`. Методы `getPhotoDirectory`, `createPhotoPaths`,
`writePhoto`, `removeCreatedPhoto(s)`, `removePreviousPhoto`, `removeFiles`, `removeAccountFiles`, `getPhotoFilePath`, `preparePhotos`, `convertPhotos`,
`saveListingPhotos` удалить. Контейнер: `imageProcessor(sharp)`, `photoStorage(fs)`, `listingPhotoService` — до сервисов, которые их используют.

**Готово, когда:** typecheck/test зелёные (`profile-files`, `signup`, `listingManagement`, `account`, `redesign-write` переведены на фейковые
`photoStorage`/`imageProcessor`); `grep -rn "sharp\|fs/promises" src/service` — только `imageProcessor.ts`, `photoStorage.ts` (и тип в контейнере);
ручная проверка: публикация объявления с фото, правка с удалением/добавлением фото, смена аватара — старые файлы удаляются, новые на месте.
`server/ARCH.md` «File Operations» описывает `PhotoStorage` и `FileChangeSet`.

---

## Этап 5. Объявления: репозиторий, фильтры, политика доступа

Ветка: `refactor/server-listings`. Репозиторий вводим **только для объявлений**; остальные сервисы остаются на моделях.

### 5.1 Роли и политика
- `src/service/roleService.ts`: `class RoleService(user, role)` с `isAdmin(userId, transaction?)` — перенос из `ListingManagementService` без изменений.
- `src/service/listingAccessPolicy.ts`: `class ListingAccessPolicy(roleService, ownUserService: Pick<OwnUserService, 'isEmailVerified'>)`:
  - `assertOwner(listing: { userId: number | null }, actorId)` → иначе `AppError(403, 'FORBIDDEN', 'Access denied')`;
  - `async assertOwnerOrAdmin(listing, actorId, transaction)`;
  - `async assertCanSetStatus(listing, actorId, nextStatus, transaction)` — точная логика из `updateStatus` (не владелец и не админ →
    FORBIDDEN; владелец активирует без подтверждённой почты → `403 EMAIL_NOT_VERIFIED 'Email is not verified'`).

### 5.2 Фильтры и репозиторий
- `src/service/listingFilters.ts`: перенести без изменений `Filters`, `getSelectedTagIds`, `getLocationWhere`, `getListingWhere`;
  добавить `buildTagMatchCondition(tagIds: number[])` — текущий `Sequelize.literal` подзапрос по `ListingTags`. Экспорт объектом.
- `src/repositories/listingRepository.ts`: `class ListingRepository(listing, location, tags, user, like, listingPhoto)`; методы — перенос
  запросов из `ListingService`/`PublishListingService` без изменения опций Sequelize:
  `readIncludes(locationWhere?)`, `findReadById(id, transaction?)`, `countByOwner(userId)`,
  `findOwnPage(userId, position: { c: string; i: number } | null, pageSize)` (возвращает `pageSize + 1` строк),
  `findFilteredPage({ where, locationWhere, offset, limit })` (включая `duplicating = true` для location),
  `findFresh(limit)`, `findTopByLikes(limit)`, `findLikedByUser(userId)`, `searchTags(query)`, `countExistingTags(tagIds, transaction)`,
  `lockById(id, transaction)` (возвращает строку или `null`).
- `ListingService` после: разбор пагинации/курсора (этап 3) → репозиторий → формирование `{ items, total, ... }`. `getReadIncludes` удалить.

### 5.3 Развязать публикацию и управление
- `PublishListingService(sequelize, listingRepository, location, listingTags, listingPhotoService)`: `parseListingInput` (этап 3) →
  `listingPhotoService.prepare(files, { required: true })` → транзакция: проверка тегов (`countExistingTags !== tagIds.length` → `invalid('Unknown tag ID')`),
  `createListingWithRelations`, `saveAll`, `findReadById`.
- `ListingManagementService(sequelize, listingRepository, location, listingTags, listingPhoto, like, listingPhotoService, photoStorage, listingAccessPolicy)` —
  **без** зависимости от `PublishListingService`; проверки доступа через политику; порядок операций в транзакциях и коды ошибок — прежние
  (pre-check владельца до парсинга тела в `updateListing` сохранить).
- Контейнер обновить; `listingManagement.test.js`, `listingController.test.js`, `listing-read.test.js`, `listingPagination.test.js` — на новые конструкторы.
- Тесты `tests/listingAccessPolicy.test.js`: владелец/админ/чужой для каждого метода; активация владельцем без почты; роль берётся из `roleService`, не из токена.

**Готово, когда:** typecheck/test зелёные; `grep -n "publishListingService" src/service/listingManagementService.ts` пусто;
`grep -rn "findAll\|findAndCountAll\|literal" src/service/listingService.ts` пусто; ручная проверка каталога (фильтры по тегам/городу/цене, пагинация),
«Мои объявления» (курсор), «Топ», «Избранное», архив/активация/удаление админом. `server/ARCH.md`: описать `src/repositories/` и политику.

---

## Этап 6. WebSocket: разборка `connection.ts`

Ветка: `refactor/server-websocket`. Протокол чата **не меняется**.

**Инварианты (покрыть тестами в `chat.test.js`, существующие кейсы не трогать):** коды закрытия 4001 `Session revoked` и 1001
`Server shutting down`, `terminate` через 2000 мс; heartbeat 30 000 мс; лимит 20 сообщений за 10 000 мс только для `ADD_MESSAGE`;
проверка отзыва в `connect` (TTL 60 000 мс, максимум 1000 записей, `null` = отозвать все); `SET_USERS` при подключении и отключении;
`ADD_MESSAGE` доставляется всем сокетам отправителя и получателя; тексты `CHAT_ERROR` (русские) и поля эха `requestId`/`receiverId`;
неизвестный `type` — без ответа.

### Задачи
- 6.1 `src/ws/socketUtils.ts`: `send(socket, action)` и `closeSocket(socket, code, reason, schedule = setTimeout)` — перенос.
- 6.2 `src/ws/revocationCache.ts`: `class RevocationCache(now = Date.now, ttlMs = 60_000, maxEntries = 1_000)` с `remember(userId, tokenVersion)`,
  `isRevokedSession(userId, tokenVersion)`; чистая функция `isRevoked(tokenVersion, revokedVersion)`; экспорт `Object.assign(RevocationCache, { isRevoked })`.
  Логика `rememberRevocation`/`pruneRevocations`/`isRevokedSession` — без изменений.
- 6.3 `src/ws/connectionRegistry.ts`: `class ConnectionRegistry` — `add(connection)`, `remove(socket)`, `broadcastOnline()`,
  `sendToUsers(userIds: number[], action)`, `closeRevoked(userId, tokenVersion)`, `closeAll(code, reason)`.
- 6.4 `src/ws/messageRateLimiter.ts`: `class MessageRateLimiter(windowMs, max, now = Date.now)` с `tryConsume(): boolean` (экземпляр на соединение).
- 6.5 `src/ws/chatActionHandlers.ts`: `createChatActionHandlers({ chatService, ownUserService, registry })` → объект
  `{ GET_HISTORY_PAGE, INITIALIZE, ADD_MESSAGE }`, каждый `(ctx: { socket; user; state: { receiverId: number; requestId?: string } }, payload) => Promise<void>`;
  хендлеры заполняют `ctx.state` в тех же местах, где сейчас присваиваются `receiverId`/`requestId`, чтобы общий `catch` в `connection.ts`
  отправлял прежний `CHAT_ERROR`.
- 6.6 `src/ws/connection.ts`: `createChatConnections(deps)` собирает 6.1–6.5; публичный API `{ connect, closeAll, closeUserConnections }` прежний;
  в `connect`: проверка отзыва → регистрация → heartbeat → `message` (парсинг, rate limit, выбор хендлера по `type`, общий `catch`) → cleanup.
- Юнит-тесты на `RevocationCache` (истечение TTL, вытеснение > 1000, `null`), `MessageRateLimiter`, `ConnectionRegistry.closeRevoked`.

**Готово, когда:** typecheck/test зелёные; `connection.ts` < 120 строк; ручная проверка: два браузера переписываются, история подгружается,
смена пароля в одной вкладке закрывает сокеты другой (4001) и текущая вкладка переподключается.
`server/ARCH.md`, пункт `server/src/ws/`, описывает новые модули.

---

## Этап 7. Документация и финальная проверка (main session)

- `server/ARCH.md`: сверить все разделы с кодом (поток запроса, composition root, Error Handling, `validation/`, `repositories/`,
  File Operations, WS). Убрать устаревшие формулировки про `export = new X` и allowlist'ы.
- `server/CLAUDE.md`: обновить «Key points» (контейнер, `asyncHandler`, `FileChangeSet`, политика, где жить запросам).
- `docs/server-refactor-progress.md` закрыть и перенести в `docs/archive/`.
- `/verify` для server и client; `reviewer` на суммарный diff против `docs/error-shape-contract.md` и ARCH.md.

## Verification (сквозная)

- Каждый этап: `cd server && npm run typecheck && npm test`; число кейсов не меньше базового (этап 0).
- Этапы 2–3 (контракт): `cd client && npm test && npm run lint && npm run build`.
- Ручной прогон после этапов 1, 2, 4, 5, 6 (сервер `npm run dev`, клиент `npm run dev`): регистрация с фото, логин, refresh после
  истечения access-токена (403 без `code` → обновление), каталог с фильтрами и пагинацией, создание/правка/архив/удаление объявления,
  лайки, профиль с аватаром, чат в двух вкладках, смена пароля (закрытие сокетов 4001), удаление аккаунта (файлы удалены).
- Проверка утечек: ни один 500-ответ не содержит `error.message`, SQL или stack (`tests/asyncHandler.test.js`).
