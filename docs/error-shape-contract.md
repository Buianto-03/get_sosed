# Error shape contract

Статус: **согласован 2026-12-16**. Изменения после согласования — в Refinements.
Ветка `refactor/server-error-handling` (стек поверх `refactor/server-composition-root`, PR #5:
этап 2 опирается на классы и контейнер этапа 1). План: `docs/server-refactor-plan.md`, этап 2.

## Scope

Входит: единая обработка ошибок HTTP-хендлеров через `asyncHandler`/`sendHttpError`;
единая форма тела ошибки `{code, message}` для маршрутов, которые сейчас отдают `{error}`
или `{message:'server error'}`; запрет утечки `error.message` в 500 (`likeController`).

Не входит: изменения клиента; новые коды для уже существующих 4xx; валидация id в
`/api/likes/:id` (этап 3); WebSocket; формат ответов успеха.

## Ownership

- **Main session:** этот контракт, согласование, журнал `docs/server-refactor-progress.md`, ручная проверка.
- **backend** (Sonnet): `server/src/utils/{sendHttpError,asyncHandler}.ts`, все `server/src/controllers/*.ts`,
  `server/src/service/listingService.ts` (только удаление пустых try/catch в `getTagsLikeStr`,
  `getTopListingsByLikes`), `server/docs/openapi.yaml`, `server/ARCH.md` («Error Handling»),
  `server/tests/*` (новый `asyncHandler.test.js`, тесты контроллеров).
- **reviewer** (Opus) — diff этапа против этого контракта, плана и `server/ARCH.md`.

## General

- Тело любой ошибки из хендлеров контроллеров: `{code: string, message: string}`.
- `AppError` со статусом 400–499, брошенный сервисом или контроллером, **публичен**:
  отдаётся со своим `status`, `code`, `message`, без лога.
- Всё остальное (обычный `Error`, не-`Error`, `AppError` 5xx): лог `console.error(<log>, error)`;
  статус — `error.status` для `AppError` 500–599, иначе 500; тело — fallback маршрута
  `{code, message}`. `error.message`, SQL и stack в ответ не попадают.
- Если заголовки уже отправлены — только лог, ответ не трогаем.
- Ранние ответы до вызова сервиса (невалидный `:listingId` → 404 `LISTING_NOT_FOUND`,
  403/404 в `userController`, 400 для tags) становятся `throw new AppError(...)` с теми же
  статусом, кодом и сообщением.

## Изменения поведения (только эти)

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

Правило «`AppError` 4xx публичен» по аудиту плана не меняет ни один текущий ответ: все
`AppError` 4xx, достижимые из каждого хендлера, уже есть в его allowlist'е. Reviewer
перепроверяет это по коду.

Клиент поле `error` не читает (проверено `grep` по `client/src` 2026-12-16), поэтому правок
фронтенда нет. Клиентские `npm test` и `npm run build` прогоняются как регрессия.

## Fallback'и хендлеров

`log` = `message` + `:` (например, `Cannot load likes:`), кроме отмеченных.

| Контроллер.хендлер | code | message | log |
|---|---|---|---|
| auth.login | `LOGIN_FAILED` | `Cannot log in user` | |
| auth.signup | `SIGNUP_FAILED` | `Cannot sign up user` | |
| auth.verifyEmail | `EMAIL_VERIFICATION_FAILED` | `Cannot verify email` | |
| auth.resendVerification | `VERIFICATION_RESEND_FAILED` | `Cannot send verification email` | `Cannot resend verification email:` |
| auth.forgotPassword | `PASSWORD_RESET_REQUEST_FAILED` | `Cannot request password reset` | |
| auth.resetPassword | `PASSWORD_RESET_FAILED` | `Cannot reset password` | |
| account.changePassword | `PASSWORD_CHANGE_FAILED` | `Cannot change password` | |
| account.deleteAccount | `ACCOUNT_DELETE_FAILED` | `Cannot delete account` | |
| user.getReceiverUsers | `CONVERSATIONS_LOAD_FAILED` | `Cannot load conversations` | |
| user.getSummary | `USER_LOAD_FAILED` | `Cannot load user` | |
| user.patchUser | `PROFILE_UPDATE_FAILED` | `Cannot update profile` | |
| listing.updateListing | `LISTING_UPDATE_FAILED` | `Cannot update listing` | |
| listing.updateListingStatus | `LISTING_STATUS_UPDATE_FAILED` | `Cannot update listing status` | |
| listing.deleteListing | `LISTING_DELETE_FAILED` | `Cannot delete listing` | |
| listing.getListingById | `LISTING_LOAD_FAILED` | `Cannot load listing` | |
| listing.getMine | `OWN_LISTINGS_LOAD_FAILED` | `Cannot load own listings` | |
| listing.createListing | `LISTING_PUBLISH_FAILED` | `Cannot publish listing` | |
| listing.getFilteredListingsPage | `FILTERED_LISTINGS_LOAD_FAILED` | `Cannot load filtered listings` | |
| listing.getFreshListings | `FRESH_LISTINGS_LOAD_FAILED` | `Cannot load fresh listings` | |
| listing.getTagsBySearch | `TAGS_SEARCH_FAILED` | `Cannot search tags` | |
| listing.likedListingsHandler | `LIKED_LISTINGS_LOAD_FAILED` | `Cannot load liked listings` | |
| listing.getTopListingsByLikes | `TOP_LISTINGS_LOAD_FAILED` | `Cannot load top listings` | |
| like.getLikes | `LIKES_LOAD_FAILED` | `Cannot load likes` | |
| like.setLike | `LIKE_CREATE_FAILED` | `Cannot like listing` | |
| like.deleteLike | `LIKE_DELETE_FAILED` | `Cannot remove like` | |

## Не меняется

- `403` текстом `Invalid access token` из `verifyAccessToken` (триггер refresh в клиенте),
  `401` + очистка cookie из `verifyRefreshToken`.
- `SessionController.refresh` (включая `SESSION_REVOKED` с очисткой cookie),
  `HealthController.getHealth` (503), `AuthController.logout` — остаются как есть.
- Финальный error handler и 404/426 в `app.ts`; rate limit 429.
- Все текущие 4xx: статусы, коды и сообщения.

## OpenAPI

- Маршруты из таблицы изменений: вместо схем с `error:` / `message`-only — `{code, message}`
  с `required: [code, message]`. Общей схемы ошибки в `openapi.yaml` нет (ошибки описаны
  inline), поэтому описываем так же inline, как соседние маршруты; `code` — `enum` с кодом маршрута.
- `/api/listings/tags`: добавить 400 `INVALID_TAG_QUERY`.

## Refinements

(пусто)

## Этап 3: валидация id в пути

Статус: **согласован 2026-12-16**. Ветка `refactor/server-validation`.
План: `docs/server-refactor-plan.md`, этап 3.

### Scope

Входит: общий разбор id ресурса из пути (`src/validation/ids.ts`, `parseResourceId`) в
`listingController`, `userController`, `likeController`. Перенос парсеров пагинации и тела
объявления в `src/validation/` (3.2, 3.3) поведения не меняет.

Не входит: id в теле запроса и в WebSocket; изменения клиента; middleware `validate`, zod.

### Правило

Валидный id — строка `^[1-9]\d*$`, значение не больше `2147483647`. Всё остальное отклоняется
до обращения к сервису, ответом маршрута «не найдено» или «запрещено».

### Изменения поведения (только эти)

| Маршрут | Вход | Было | Станет |
|---|---|---|---|
| `GET /api/likes/:listingId` | невалидный id | 500 `LIKES_LOAD_FAILED` или 200 | 404 `LISTING_NOT_FOUND` |
| `POST /api/likes/:listingId` | невалидный id | 500 `LIKE_CREATE_FAILED` или 404 | 404 `LISTING_NOT_FOUND` |
| `DELETE /api/likes/:listingId` | невалидный id | 500 `LIKE_DELETE_FAILED` или 200 `{listingId: null, deleted: false}` | 404 `LISTING_NOT_FOUND` |
| `GET /api/listings/:listingId` | id > 2147483647 | 500 `LISTING_LOAD_FAILED` | 404 `LISTING_NOT_FOUND` |
| `GET /api/listings/:listingId` | не десятичная запись (`1.0`, `01`, `1e3`, `0x1`) | как числовой id | 404 `LISTING_NOT_FOUND` |
| `GET /api/users/:userId/summary` | id > 2147483647 | 500 `USER_LOAD_FAILED` | 404 `USER_NOT_FOUND` |

Тело 404 для объявления: `{code:'LISTING_NOT_FOUND', message:'Listing not found'}`.

Не меняется: `GET`/`PATCH /api/users/:userId` (чужой или невалидный id уже даёт 403
`FORBIDDEN`); `PATCH`, `DELETE /api/listings/:listingId` и `/status` (уже используют это
правило); ответы для валидного id несуществующего объявления; порядок middleware (без токена
`POST`/`DELETE /api/likes` по-прежнему отвечают 403 до проверки id).

### Ownership

- **Main session:** этот раздел, журнал, ручная проверка.
- **backend** (Sonnet): `server/src/validation/*`, `server/src/controllers/{listing,user,like}Controller.ts`,
  `server/src/service/{like,listing,publishListing,listingManagement}Service.ts`,
  `server/docs/openapi.yaml` (404 для `/api/likes/{listingId}`), `server/ARCH.md`, `server/tests/*`.
- **reviewer** (Opus) — diff этапа против этого раздела, плана и `server/ARCH.md`.
