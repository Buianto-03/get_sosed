# Server refactor progress

План: `docs/archive/server-refactor-plan.md` (согласован 2026-12-16). Рефакторинг закрыт 2026-12-16.

## 2026-12-16 — этап 7 (документация и финальная проверка) — рефакторинг закрыт

Branch: `refactor/server-docs` — стек поверх `refactor/server-websocket` (PR #5–#10 ещё открыты).
Исполнитель — main session (Opus), ревью — `reviewer` (Opus).

### Done
- `server/ARCH.md` сверен с кодом: composition root, `configs/env.ts`, `types/`, `utils/`, `container.ts` и `server.ts`, исключения для `ws/` и прямого `bcrypt` в `LoginService`/`SignupService`, проверка `query` в `getTagsBySearch`, удалённые `GET /api/listings` и `POST /api/listings/filters`, `closeRevokedSocket`.
- `server/CLAUDE.md` «Key points»: контейнер, `asyncHandler` и три обработчика-исключения, правило ошибок 4xx/5xx, `validation/`, `FileChangeSet`, `ListingAccessPolicy`, WS-модули.
- По ревью: `server/docs/README.md` (28 операций, единый формат ошибок и его исключения, 401 с пустым телом, 500 `SESSION_REFRESH_FAILED`, удалённые маршруты каталога), заголовок `openapi.yaml` (все исключения из `{code, message}`).
- План и журнал перенесены в `docs/archive/`.

### Checks
- Сервер: `npm run typecheck` — OK; `npm test` — 262 pass / 0 fail (база этапа 0 — 206).
- Клиент: `npm test` 440 pass (91 файл), `npm run lint` OK, `npm run build` OK.
- Ревью суммарного diff `dev...HEAD` против `docs/error-shape-contract.md` и ARCH.md: critical/high нет; HTTP-ответы меняются только по строкам контракта; средние и низкие замечания — по документации, исправлены.
- `prettier --check docs/openapi.yaml` падал и до этапа (не трогал форматирование файла).

### Not run
- Ручной прогон через UI клиента для этапов 1–6 (проверено на уровне HTTP/WS-скриптов).
- `scripts/check-listing-collections.js` на scratch-БД.

### Remaining
- [ ] Влить PR #5–#10 и PR этапа 7 по порядку стека.
- [x] Прямые вызовы `bcrypt` в `LoginService`/`SignupService` заменены на `PasswordService` (ветка `refactor/server-password-hashing`).
- [ ] Не исправлялось: nit'ы этапов 1, 3, 6 ниже.

## 2026-12-16 — этап 6 (разборка WebSocket)

Branch: `refactor/server-websocket` — запушено, PR #10 в `dev` (содержит коммиты этапов 1–5).
Исполнитель — `backend` (Opus), ревью — `reviewer` (Opus).

### Done
- 6.1–6.6: `ws/socketUtils.ts`, `revocationCache.ts`, `connectionRegistry.ts`, `messageRateLimiter.ts`, `chatActionHandlers.ts`; `connection.ts` — 119 строк; `tests/wsModules.test.js`; `server/ARCH.md` (включая строку о подписке на отзыв сессий).
- Отклонения от плана: помощник `closeRevokedSocket`; `parseAction`, `getEcho`, `selectHandler` — свойства экспорта `chatActionHandlers`.

### Checks
- `npm run typecheck` — OK; `npm test` — 262 pass / 0 fail; кейсов `test(` — 262 (было 247).
- Живой прогон скриптом на временной БД `sosed_stage6_scratch` (удалена): доставка в обе вкладки и получателю, история, неизвестный `type` без ответа, 21-е сообщение — `TOO_MANY_REQUESTS`, смена пароля закрывает старые вкладки с 4001, старый cookie — 401, переподключение с новым cookie, SIGTERM — 1001.
- Ревью: блокеров и high нет; low (не исправлялись): типовые импорты в `chatActionHandlers` без `import type`, `connection.ts` у границы 120 строк.

### Not run
- Чат в UI двух браузеров, включая автоматическое переподключение клиента после смены пароля.

### Remaining
- [x] PR этапа 6 — #10.
- [x] Этап 7. Документация и финальная проверка — см. запись выше.

## 2026-12-16 — этап 5 (репозиторий объявлений и политика доступа)

Branch: `refactor/server-listings` — стек поверх `refactor/server-files` (PR #5–#8 ещё открыты).
Последний код-коммит `af9f768`; запушено, PR #9 в `dev`.
Исполнитель — `backend` (Sonnet), ревью — `reviewer` (Opus).

### Done
- 5.1 `a75695a` — `RoleService`, `ListingAccessPolicy`, `tests/listingAccessPolicy.test.js`.
- 5.2 `e725eb7` — `repositories/listingRepository.ts`, `service/listingFilters.ts`.
- 5.3 `6ebc58d` — `ListingManagementService` без зависимости от `PublishListingService`; `ARCH.md`.
- `af9f768` — по ревью: тест на `Unknown tag ID` при редактировании.
- Отклонения от плана: `PublishListingService` получает и `PhotoStorage`; в репозитории есть ещё `create` и `findOwnerById`; проверка тегов (`countExistingTags`) записана в обоих сервисах; из `ListingService` убран неиспользуемый `listingTag`; политика подключена уже в 5.1.

### Checks
- `npm run typecheck` — OK; `npm test` — 247 pass / 0 fail; кейсов `test(` — 247 (было 241).
- Оба grep из «Готово, когда» — пусто.
- Ручная: 55 HTTP-запросов (каталог с фильтрами, топ, избранное, свои объявления с курсором, создание, правка, статус, удаление, отказы 400/403/404) против сборок этапа 4 и 5 на копиях одной временной БД — ответы совпали (даты, UUID, JWT и курсор нормализованы); базы удалены.
- Ревью: блокеров, high и medium нет.

### Not run
- Те же сценарии через UI клиента.
- `scripts/check-listing-collections.js` на scratch-БД.

### Remaining
- [x] PR этапа 5 — #9.

## 2026-12-16 — этап 4 (изображения и файлы)

Branch: `refactor/server-files` — стек поверх `refactor/server-validation` (PR #5–#7 ещё открыты).
Последний код-коммит `c0279e3`; запушено, PR #8 в `refactor/server-validation`.
Исполнитель — main session (Sonnet), ревью — `reviewer` (Opus).

### Done
- 4.1 `17548b6` — `ImageProcessor`, `PhotoStorage`, `FileChangeSet`, `ListingPhotoService`, `tests/files.test.js`.
- 4.2 `c0279e3` — сервисы и `container.ts` на новых адаптерах; `ARCH.md` «File Operations» и исключение для `FileChangeSet` в «Dependencies and Structure».
- Отклонения от плана: `writeListingPhoto`/`writeUserPhoto` принимают `beforeWrite` (имя файла рождается в хранилище, а учесть путь надо до записи); `FileChangeSet.trackCreated` пропускает пути внутри уже учтённого каталога (один `rm` и одна строка лога при откате публикации, как раньше), сообщения в нём необязательны; тесты используют настоящие `PhotoStorage`/`ImageProcessor` поверх фейковых `fs`/`sharp` (сохранены точные проверки путей и порядка).
- Изменённые ожидания в тестах: `mkdir` перед каждым фото объявления (`redesign-write.test.js`), `recursive: false` при удалении файла (`signup.test.js`).

### Checks
- `npm run typecheck` — OK; `npm test` — 241 pass / 0 fail; кейсов `test(` — 241 (было 235).
- `grep -rn "sharp\|fs/promises" src/service` — только `imageProcessor.ts`, `photoStorage.ts`.
- Ручная на временной БД `sosed_stage4_scratch` (удалена после прогона), HTTP против сборки: регистрация с фото; публикация с 3 фото; правка −1/+2 (старый файл удалён, БД совпадает с диском); смена, удаление и повторная загрузка аватара (остаётся только новый файл); удаление объявления и аккаунта (каталоги удалены). Прогон — до правок по ревью, они не меняют поведение.
- Ревью: блокеров и high нет; замечания исправлены.

### Not run
- Те же сценарии через UI клиента.

### Remaining
- [x] PR этапа 4 — #8 (база — ветка этапа 3).
- [x] Этап 5: `PublishListingService` получает и `PhotoStorage` (нужен для `listingDirectory`), в сигнатуре из п. 5.3 плана его нет.

## 2026-12-16 — этап 3 (слой валидации входа)

Branch: `refactor/server-validation` — стек поверх `refactor/server-error-handling` (PR #5 и #6 ещё открыты).
Последний код-коммит `f6c9101`; не запушено, PR не открыт.
Контракт: `docs/error-shape-contract.md`, раздел «Этап 3» (согласован 2026-12-16, `f91b9a4`).
Исполнитель — `backend` (Sonnet), ревью — `reviewer` (Opus).

### Done
- 3.1 `ef6c5ae` — `validation/ids.ts` (`parseResourceId`) в контроллерах объявлений, пользователей и лайков; `LikeService` принимает `number`; openapi: 404 для likes, `maximum` path id = 2147483647.
- 3.2 `7dbd0fb` — парсеры пагинации и курсоры в `validation/pagination.ts`.
- 3.3 `e52eb57` — `validation/listingInput.ts` (`parseListingInput`, `parseRemovePhotoIds`); `ARCH.md`.
- `f6c9101` — Prettier для `tests/validation.test.js`.

### Checks
- Сервер: `npm run typecheck` — OK; `npm test` — 235 pass / 0 fail; кейсов `test(` — 235 (было 225).
- Клиент: `npm test` 440 pass (91 файл), `npm run lint` OK, `npm run build` OK.
- `grep -rn "parseListingId\|isValidId" server/src` — пусто.
- Ручная (`npm run dev`): `/likes/abc`, `/likes/01`, `/likes/2147483648`, `/listings/1.0`, `/listings/1e3`, `/listings/2147483648` → 404 `LISTING_NOT_FOUND`; `/likes/1`, `/listings/1` → 200.
- Ревью: блокеров и should-fix нет.

### Not run
- `/users/:id/summary` и `POST`/`DELETE /likes` вживую (нужен токен) — покрыты тестами контроллеров.

### Remaining
- [x] PR этапа 3 — #7.
- [x] Этап 4. Изображения и файлы — см. запись выше.
- [ ] Nit ревью (не исправлялись): `publishListingService` импортирует `invalid` из `validation/listingInput`; `requireListingId` повторён в двух контроллерах.

## 2026-12-16 — этап 2 (единая обработка ошибок HTTP)

Branch: `refactor/server-error-handling` — стек поверх `refactor/server-composition-root` (PR #5 ещё не влит в `dev`;
этап 2 опирается на классы этапа 1). Последний код-коммит `a5f4dd3`; не запушено, PR не открыт.
Контракт: `docs/error-shape-contract.md` (согласован 2026-12-16, `4eee064`; `docs/*` в `.gitignore` — добавлен `-f`, как остальные контракты).
Исполнитель — `backend` (Sonnet), ревью — `reviewer` (Opus).

### Done
- 2.1 `3fc8816` — `utils/sendHttpError.ts`, `utils/asyncHandler.ts`, `tests/asyncHandler.test.js`.
- 2.2 `43e4e28` — все хендлеры (кроме `refresh`, `getHealth`, `logout`) через `asyncHandler` с fallback'ами из контракта; allowlist'ы, `sendError`, `sendManagementError`, `isExpectedError` удалены; ранние ответы → `throw new AppError`; пустые try/catch в `listingService` (`getTagsLikeStr`, `getTopListingsByLikes`) удалены. Тестовый vm-хелпер `tests/errorUtils.cjs`.
- 2.3 `1d43e90` — `openapi.yaml` (8 маршрутов на `{code, message}`, 400 `INVALID_TAG_QUERY`), `ARCH.md` «Error Handling».
- По ревью: `ec4d221` Prettier; `aabed27` тесты на 7 непокрытых fallback'ов и на логирование tags/liked/top, удалены мёртвые ветки загрузчиков; `a5f4dd3` общий тип `ErrorFallback` (`src/types/errors.ts`), формулировки в openapi и ARCH.md.
- Аудит «AppError 4xx публичен»: исполнитель и reviewer независимо — все достижимые 4xx уже были в allowlist'ах, `AppError` 5xx в коде нет; ответы меняются только по 8 строкам контракта. Пять старых тестов, бросавших `AppError` 4xx с кодом вне allowlist'а и ждавших 500, переведены на обычный `Error` (смысл сохранён), добавлены кейсы «неизвестный AppError 4xx публичен».

### Checks
- Сервер: `npm run typecheck` — OK; `npm test` — 225 pass / 0 fail; кейсов `test(` — 225 (было 209).
- `grep -rn "error:" src/controllers` — пусто. `grep -rn "errorDetails(error).message" src/controllers` — одна строка `healthController.ts:14` (только лог; `getHealth` по контракту не трогаем).
- Клиент: `npm test` 440 pass (91 файл), `npm run lint` OK, `npm run build` OK.
- Ручная (`npm run dev`): `/api/listings/tags?query[]=a` → 400 `INVALID_TAG_QUERY`; поиск тегов, top, `/listings/1`, `/likes/1` — 200; `/listings/abc`, `/listings/999999` → 404 `LISTING_NOT_FOUND`; login → 401 `INVALID_CREDENTIALS`; verify → 400 `INVALID_TOKEN`; `fresh?limit=abc` → 400 `INVALID_PAGINATION`; без токена → 403 `Invalid access token` (текст).
- Ревью: блокеров нет; should-fix и nit'ы исправлены.

### Not run
- 500-ответы вживую (нужен сбой БД) — покрыты тестами контроллеров и `asyncHandler.test.js`.

### Remaining
- [x] PR этапа 2 — #6 (база — ветка этапа 1).

## 2026-12-16 — этап 1 (composition root)

Branch: `refactor/server-composition-root` (от `dev` at `d93b09b`), последний код-коммит `3689d2d`; запушено, PR #5 в `dev`.
Исполнитель — `backend` (Opus), ревью — `reviewer` (Opus).

### Done
- 1.1 `f95db97` — `loadConfig` + `AppConfig` (`src/types/config.ts`), тест в `env.test.js`.
- 1.2 `d2dabe7` — `createTokenGenerator`, тип `GenerateTokens` в `src/types/auth.ts`.
- 1.3 `2d7b627` — 17 сервисов экспортируют классы.
- 1.4 `71ee2cd` — 7 контроллеров экспортируют классы.
- 1.5 `23c2a56` — фабрики `createVerifyAccessToken/RefreshToken`, `createRequireVerifiedEmail`, `createRateLimiters`.
- 1.6 `9dba42f` — фабрики роутеров, `createWsServer`, `createUpgradeHandler`, `createChatConnections`, `createApp`.
- 1.7 `d689ead` — `src/container.ts`, `server.ts` через контейнер.
- 1.8 `ae6b507` — тесты конструируют классы/фабрики напрямую; новый `tests/container.test.js` (порядок и аргументы конструкторов, один `createRateLimiters()`, подписка на отзыв сессий).
- `440e591` — `server/ARCH.md` «Dependencies and Structure» переписан.
- По ревью: `a705112` — `scripts/check-listing-collections.js` берёт сервер из контейнера (после 1.6 падал на `server.listen`); `3689d2d` — тест контейнера проверяет общее число экземпляров, в ARCH.md уточнено «`process.env` — внутри `src/`».
- Коммиты 1.2–1.7 по отдельности не зелёные (экземпляры создаёт только контейнер из 1.7, тесты переезжают в 1.8); зелёные 1.1, 1.8 и всё после.

### Checks
- `npm run typecheck` — OK; `npm test` — 209 pass / 0 fail; кейсов `test(` — 209 (база 206).
- `grep -l "db/models"` по сборке service/controllers/middlewares/router/ws — пусто на чистой сборке (`tsc --outDir` во временный каталог). В `server/build/src` лежат 16 неотслеживаемых устаревших файлов без исходников (`service/p0Store.js` и др., вероятно остатки потерянной P0-работы) — не удалялись, из-за них grep по `build/` не пуст.
- `grep -rn "process.env\|dotenv" src` — только `server.ts`, `configs/env.ts`, `configs/cookiesConfig.ts`, `container.ts`.
- Ручная: `npm run dev` поднимается; `/api/health` → `{"status":"ok"}`; `/api/nope` → 404; без токена `/api/users/me/summary` → 403; в браузере (клиент из `server/dist`) refresh-токен, «Свежие», избранное, каталог (40 вариантов, фильтры) — OK. Логин и чат — скриптом (scratchpad `chat-check.cjs`, сид-пользователи 1 и 2): логин 200, WS без cookie → 401, `SET_USERS`, `INITIALIZE`, `HISTORY_PAGE`, `ADD_MESSAGE` доставлен в обе вкладки отправителя и получателю.
- Ревью: блокеров нет; should-fix (скрипт) и nit'ы (тест контейнера, ARCH.md) исправлены.

### Not run
- Логин и чат в UI в двух вкладках браузера (в панели браузера активна сессия пользователя — проверено на уровне API/WS).
- `scripts/check-listing-collections.js` на scratch-БД (только `node --check` и сборка контейнера).

### Remaining
- [x] PR этапа 1 в `dev` — #5.
- [x] Сделано на этапе 7: `server/CLAUDE.md` всё ещё говорит «export the instance with `export =`»; `server/ARCH.md` (строка о том, что `ws/connection.ts` подписывается на отзыв сессий — теперь это делает `src/container.ts`).
- [ ] Nit ревью (не исправлялся, план предписывает `import X = require`): под `tsx` (`npm run dev`) импорты, используемые только в типах, остаются рантайм-`require`; циклов нет, поведение не меняется.

## 2026-12-16 — этап 0 (базовая линия)

Branch: `dev` at `a89d640`; uncommitted: только этот журнал. Код сервера не менялся.

### Done
- `cd server && npm run typecheck` — OK (exit 0).
- `cd server && npm test` (build + `node --test tests/*.test.js`) — 206 тестов, pass 206, fail 0, skipped 0, todo 0.
- Кейсов `test(` в `tests/*.test.js`: 206 (`grep -c "^test(" tests/*.test.js | awk -F: '{s+=$2} END {print s}'`).
- Окружение: Node v24.21.0.

### Baseline (для этапов 1–7)
- Число кейсов `test(` и число проходящих тестов не должно опускаться ниже 206.

### Remaining
- [x] Этап 1. Composition root и экспорт классов (`refactor/server-composition-root`, `backend` Opus) — см. запись выше.
- [x] Этап 2. Единая обработка ошибок HTTP — см. запись выше.
- [x] Этап 3. Слой валидации входа — см. запись выше.
- [x] Этап 4. Изображения и файлы — см. запись выше.
- [x] Этап 5. Объявления: репозиторий, фильтры, политика доступа — см. запись выше.
- [x] Этап 6. WebSocket: разборка `connection.ts` — см. запись выше.
- [x] Этап 7. Документация и финальная проверка — см. запись выше.
