# MVP contract

Статус: **согласован 2026-12-09**. Изменения после согласования — в Refinements.
Ветка `feature/essentials`. План волн: B1/B2/B4/F1/F2 → B3/B5/F3 → F4/F5.

## Scope

Входит: подтверждение email и сброс пароля по почте, смена пароля и удаление
аккаунта, редактирование/снятие/удаление объявлений владельцем, снятие и
удаление админом, закрытие утечек email/телефона, ограниченные выборки,
rate limit, security-заголовки, health, отзыв сессий через `tokenVersion`.

Не входит: outbox и воркер почты (письмо шлётся сразу после коммита),
уведомления о сообщениях, жалобы как сущность (только `mailto:`), блокировки,
очередь модерации, `401` для истёкшего access (остаётся `403 → refresh`),
отзыв refresh при logout, Redis (лимиты в памяти, один процесс).

## Ownership

- **Main session:** этот контракт, `server/docs/openapi.yaml` (обновляет в конце
  каждой волны по отчётам backend-задач), интеграция, `verify`, e2e, журнал.
- **B1** `backend`: `service/{listingService,likeService,userService}.ts`,
  `controllers/{listingController,userController}.ts`,
  `router/{listingRouter,userRouter}.ts`, миграция `20261210000001`, их тесты.
- **B2** `backend`: `src/{app,server}.ts`, `configs/*`, `ws/connection.ts`,
  `router/healthRouter.ts` (+ controller/service), `client/nginx.conf`,
  `compose*.yaml`, `Caddyfile`, `scripts/*`, `.github/workflows/ci.yaml`,
  `docs/production-deploy.md`.
- **B4** `backend` (Opus): `db/models/{user,emailtoken,index}.ts`, миграция
  `20261210000002`, `service/{mailService,emailTokenService,signupService,loginService,profileService}.ts`,
  `controllers/authController.ts`, `router/{authRouter,tokensRouter}.ts`,
  `middlewares/{rateLimit,requireVerifiedEmail}.ts`.
- **B3** `backend` (волна 2, после B1+B4): `service/{listingService,publishListingService,listingManagementService}.ts`,
  `controllers/listingController.ts`, `router/listingRouter.ts`, `db/models/listing.ts`, миграция `20261210000003`.
- **B5** `backend` Opus (волна 2, после B2+B4): `db/models/user.ts`, миграция
  `20261210000004`, `utils/{generateTokens,getTokenUser}.ts`, `types/auth.ts`,
  `middlewares/verifyRefreshToken.ts`, `router/tokensRouter.ts`, `ws/{upgrade,connection}.ts`,
  `service/{sessionService,accountService}.ts`, `controllers/userController.ts`, `router/userRouter.ts`.
- **F1** `frontend`: `index.html`, `public/robots.txt`, `pages/{error,legal}`,
  `widgets/footer`, `app/router/router.tsx` + `shared/config/routes.ts` (legal).
- **F2** `frontend`: `entities/listing/{api,model}`, `entities/like/model`, `app/store/http-reads.test.ts`.
- **F3** `frontend` (волна 2): `entities/session`, `features/{sign-up,sign-in}`,
  `pages/{verify-email,forgot-password,reset-password}`, баннер в `widgets/header`, маршруты.
- **F4** `frontend` (волна 3): `entities/listing/api` (мутации), `features/listing-create`,
  `pages/{listing-edit,listing-details}`, `pages/profile/ui/profile-listings-section`, маршрут.
- **F5** `frontend` (волна 3): `features/{change-password,delete-account}`, `pages/profile/ui/profile-edit-route`.
- **reviewer** — общий diff против контракта и ARCH.md. **visual-qa** — новые экраны 375/768/1280.

Общие файлы идут строго по волнам: `listingService`/`listingController`/`listingRouter`
B1 → B3; `userController`/`userRouter` B1 → B5; `db/models/user.ts`, `tokensRouter` B4 → B5;
`ws/connection.ts` B2 → B5; `routes.ts`/`router.tsx` F1 → F3 → F4.
Каждая серверная задача обновляет `vm`-карты `require` в своих тестах.

## General

- Все пути под `/api`. Новые и изменённые ошибки: `{code: string, message: string}`.
  Существующие ответы вне контракта не трогаем.
- `403` от `verifyAccessToken` (текст `Invalid access token`) остаётся триггером
  refresh в клиенте. Новые `403` всегда с JSON `{code}`; клиент не делает refresh,
  если в теле есть `code`.
- `null` — значение отсутствует; поле никогда не опускается; пустые коллекции — `[]`.
- Сортировка списков: `createdAt DESC, id DESC`.
- Rate limit (`express-rate-limit`, память процесса): `429 {code:'TOO_MANY_REQUESTS'}`
  + заголовок `Retry-After`.

| Ключ | Лимит |
| --- | --- |
| login (IP) | 10 / 15 мин |
| signup (IP) | 5 / час |
| refresh (IP) | 60 / 15 мин |
| verify, reset (IP) | 20 / час |
| forgot (IP / email) | 5 / час / 3 / час |
| resend (userId) | 1 / мин и 5 / час |

### Env

Сервер: `PUBLIC_URL` (без `/` в конце, база ссылок в письмах и разрешённый WS Origin),
`SUPPORT_EMAIL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` (`true|false`),
`SMTP_USER`, `SMTP_PASS` (опциональны), `SMTP_FROM`, `TRUST_PROXY_HOPS`
(0 напрямую, 1 dev nginx, 2 prod Caddy+nginx). В production без
`ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET`, БД, `PUBLIC_URL`, `SMTP_HOST`,
`SMTP_FROM` процесс не стартует. Dev: Mailpit в compose (`SMTP_HOST=mailpit`, порт 1025).
Клиент: `VITE_SUPPORT_EMAIL`. Все новые переменные добавляются в `server/.env.exmaple`.

## Sessions/auth

- Access 15 мин, refresh 30 дней, cookie `maxAge` = 30 дней в мс.
- Payload обоих токенов: `{user:{id,name}, ver:number}`. `getTokenUser` продолжает
  читать `payload.user`. Токены без `ver` (старые) refresh отклоняет `401` → вход заново.
- `Users.tokenVersion` (int, default 0) увеличивается при reset и смене пароля.
  Refresh и WS upgrade сверяют `ver` с БД; несовпадение → `401` + очистка cookie.
  Access-токены не сверяются с БД (окно до 15 минут принимаем).
- **Own user DTO** (login, signup, refresh, смена пароля):
  `{id, name, email, roleId, role:'Admin'|'User', emailVerifiedAt:string|null, UserProfile:{about,city,intent,habits,age,gender,photo,phoneNumber}|null}`.
  `email` и `phoneNumber` бывают только в own DTO.
- Email хранится и ищется в нижнем регистре (signup, login, forgot).

| Метод и путь | Доступ | Запрос | Ответ |
| --- | --- | --- | --- |
| `POST /auth/signup` | гость | multipart как сейчас + `consent='true'` | `200 {accessToken,user}`; `400 CONSENT_REQUIRED`, `INVALID_SIGNUP_DATA`, `INVALID_PHOTO`; `409 EMAIL_ALREADY_EXISTS`; `429` |
| `POST /auth/login` | гость | без изменений | без изменений; `429` |
| `GET /tokens/refresh` | cookie | — | `200 {accessToken,user}`; `401`; `429` |
| `POST /auth/email/verify` | публично | `{token:string}` | `200 {verified:true}`; `400 INVALID_TOKEN`; `429` |
| `POST /auth/email/resend` | access | — | `202 {sent:true}`; `409 EMAIL_ALREADY_VERIFIED`; `429` |
| `POST /auth/password/forgot` | публично | `{email:string}` | всегда `202 {sent:true}` (кроме `429`) |
| `POST /auth/password/reset` | публично | `{token,password}` | `204`; `400 INVALID_TOKEN`, `INVALID_PASSWORD`; `429` |
| `PATCH /users/me/password` | access | `{currentPassword,newPassword}` | `200 {accessToken,user}` + новая cookie; `400 INVALID_PASSWORD`; `403 WRONG_PASSWORD` |
| `DELETE /users/me` | access | `{password}` | `204` + очистка cookie; `403 WRONG_PASSWORD` |
| `GET /health` | публично | — | `200 {status:'ok'}`; `503 {status:'unavailable'}` (БД не отвечает на `SELECT 1`) |

- Пароль: 9–72 символа, минимум одна цифра (как signup + верхняя граница bcrypt).
- Токены писем: 32 случайных байта base64url, в БД только sha256. Одноразовые.
  Verify живёт 24 ч, reset 1 ч. Выпуск нового токена гасит неиспользованные
  токены того же назначения. Токены и пароли не логируются.
- Ссылки: `${PUBLIC_URL}/verify-email?token=…`, `${PUBLIC_URL}/reset-password?token=…`.
  GET страницы токен не тратит; тратит только POST.
- Письмо шлётся после коммита. Ошибка SMTP не валит signup/resend/forgot:
  логируется без токена, ответ прежний.
- Forgot для несуществующего email отвечает так же и за сопоставимое время.
- Успешный reset повышает `tokenVersion` и помечает email подтверждённым.
- Подтверждение повторно уже подтверждённого: токен всё равно `INVALID_TOKEN`
  после использования; сам verify идемпотентен по пользователю.
- `requireVerifiedEmail`: читает `emailVerifiedAt` из БД; если `null` →
  `403 {code:'EMAIL_NOT_VERIFIED'}`. Применяется к: `POST /listings`,
  `PATCH /listings/:id`, `PATCH /listings/:id/status` для владельца при переводе
  в `active`. Неподтверждённым доступны просмотр, избранное, профиль, смена пароля, удаление.
- Удаление аккаунта: в транзакции удаляются пользователь, профиль, фото профиля,
  объявления с фото/локациями/тегами, лайки (свои и на свои объявления), сообщения
  в обе стороны, email-токены. Файлы `images/users/user-{id}` и папки объявлений
  удаляются после коммита. Открытые WS этого пользователя закрываются.

## Listings

Listing DTO без изменений, плюс `status: 'active'|'archived'`; `user` = `{id,name}`.

| Метод и путь | Доступ | Ответ |
| --- | --- | --- |
| `GET /listings` | — | удаляется, см. Refinements R1 |
| `POST /listings/filters` | — | удаляется (404 через API fallback) |
| `POST /listings/filters/page`, `GET /listings/fresh`, `GET /listings/top` | публично | только `active`; у `top` порядок `likeCount DESC, id DESC` |
| `GET /listings/:id` | публично | любой статус; `404 {code:'LISTING_NOT_FOUND'}` |
| `GET /listings/mine`, `GET /listings/liked` | access | любой статус |
| `PATCH /listings/:id` | владелец, verified | `200 listing`; `400 INVALID_LISTING_DATA`; `403 FORBIDDEN`/`EMAIL_NOT_VERIFIED`; `404 LISTING_NOT_FOUND` |
| `PATCH /listings/:id/status` | владелец или Admin | `{status}` → `200 {id,status}`; `400 INVALID_LISTING_DATA`; `403`; `404` |
| `DELETE /listings/:id` | владелец или Admin | `204`; `403 FORBIDDEN`; `404` |

- `PATCH /listings/:id`: multipart с теми же полями и правилами, что POST
  (полная замена полей, тегов и локации) + `removePhotoIds` (JSON-массив id фото
  этого объявления) + новые `files`. Итог 1–10 фото, иначе `INVALID_LISTING_DATA`.
  Админ не редактирует чужие объявления.
- Новые файлы фото именуются UUID (`listing-{id}/{uuid}.webp`), в том числе в POST.
  Удаляемые файлы стираются только после коммита; созданные при ошибке — откатываются.
- Роль Admin определяется по `Roles.name` из БД на каждый запрос (не из токена).
  Назначается SQL-командой из runbook в `docs/production-deploy.md`.

## Likes, users, conversations

- `GET /likes/:listingId` и `POST /likes/:listingId`: `User` =
  `{id,name,UserProfile:{photo,about,age}|null}`. Без `email`, `phoneNumber`.
- Лайк архивного объявления разрешён; несуществующего — `404 LISTING_NOT_FOUND`.
- `GET /users` удаляется. `GET /users/:id` (диалоги): участники `{id,name,UserProfile:{photo}|null}`.
- `/users/me/*` регистрируются раньше `/users/:userId`.

## WebSocket

- Upgrade: refresh-cookie + проверка `ver` по БД; `Origin` должен совпадать с
  origin из `PUBLIC_URL`, иначе `403` (dev: `PUBLIC_URL=http://localhost:5173`).
- Heartbeat: ping каждые 30 с, без pong — `terminate`.
- `ADD_MESSAGE` от неподтверждённого → `CHAT_ERROR {code:'EMAIL_NOT_VERIFIED'}`.
- Больше 20 сообщений за 10 с → `CHAT_ERROR {code:'TOO_MANY_REQUESTS'}`, сообщение не сохраняется.
- Остальные события и payload без изменений.

## Data

Миграции аддитивные, с `down`:

1. `20261210000001-catalog-indexes.js` (B1): удаление дублей `Likes` (оставить
   меньший id), `UNIQUE Likes(userId,listingId)`, индексы `Chats(senderId,receiverId,id)`,
   `Listings(userId)`, `Locations(listingId)`, `Locations(city)`, `ListingPhotos(listingId)`,
   `ListingTags(tagId,listingId)`.
2. `20261210000002-email-verification.js` (B4): `Users.emailVerifiedAt` (backfill
   `= createdAt` для всех существующих), `Users.consentAt` (null у старых),
   `email = lower(email)` (при конфликте миграция падает с понятным сообщением,
   разбор вручную), таблица `EmailTokens(id, userId FK CASCADE, purpose 'verify'|'reset',
   tokenHash UNIQUE, expiresAt, usedAt, createdAt)` + индекс `(userId,purpose)`.
3. `20261210000003-listing-status.js` (B3): `Listings.status` NOT NULL default
   `'active'` + CHECK, индекс `(status,createdAt,id)`.
4. `20261210000004-sessions-and-cascades.js` (B5): `Users.tokenVersion` NOT NULL
   default 0; `ON DELETE CASCADE` для FK `Chats.senderId/receiverId`, `Listings.userId`,
   `UserProfiles.userId`, `Likes.userId/listingId`, `ListingPhotos`, `Locations`, `ListingTags.listingId`.

Сиды: админ сида получает `emailVerifiedAt`. `npm run db` запускает только пользователь.

## Client behavior

- Сессия: `UserT` дополняется `role`, `emailVerifiedAt`; `email` в `listing.user` удаляется из схемы.
- `/verify-email`: один POST на монтирование (guard от двойного вызова StrictMode),
  состояния pending/успех/`INVALID_TOKEN` с кнопкой повторной отправки для залогиненного.
  После успеха у залогиненного — refresh сессии.
- `/forgot-password`: всегда одинаковое сообщение «если адрес есть — письмо отправлено».
- `/reset-password`: форма нового пароля; успех → `/login`.
- Баннер «Подтвердите email» в шапке при `emailVerifiedAt === null`, кнопка resend с учётом `429`.
- `EMAIL_NOT_VERIFIED` в публикации, редактировании и чате → понятный текст со ссылкой на resend.
- Кнопки на странице объявления: владелец — «Редактировать», «Снять/Вернуть», «Удалить»;
  Admin — «Снять», «Удалить»; остальные — «Пожаловаться» (`mailto:VITE_SUPPORT_EMAIL`).
  Удаление через диалог подтверждения. После мутаций — инвалидация `mine`, деталей и каталога.
- Архивное объявление: бейдж «Снято с публикации», контакты скрыты.
- Смена пароля: новый access в store. Удаление аккаунта: logout в store, переход на `/`.
- Любая ошибка рендера/чанка — `errorElement` с «Обновить»; ошибка чанка один раз перезагружает страницу.

## Edge cases

- Два одновременных verify/reset одним токеном: только один проходит
  (`UPDATE … WHERE usedAt IS NULL` с проверкой числа строк).
- Смена пароля во время открытого WS: соединения пользователя с устаревшим `ver` закрываются.
- PATCH и DELETE одного объявления параллельно: DELETE побеждает, PATCH → `404`.
- Удаление аккаунта — его объявления в избранном у других исчезают (каскад лайков).
- Ошибка записи файла при PATCH: транзакция откатывается, новые файлы удаляются, старые не тронуты.

## Verification

- B1: тесты отсутствия `email`/`phoneNumber` в listings, likes, conversations; `GET /listings` → 404.
- B2: health 200/503, старт без секретов падает, heartbeat, nginx/compose валидны.
- B4: verify/reset успех, повтор и просрочка токена, одинаковый ответ forgot, 429, `CONSENT_REQUIRED`.
- B3: 403 на чужое, admin снимает/удаляет, архив не в каталоге, откат фото.
- B5: старый refresh не работает после смены/сброса пароля, WS с чужим Origin → 403,
  после удаления аккаунта нет строк и файлов.
- F*: тесты форм и видимости кнопок по ролям; `npm test && npm run lint && npm run build` в `client/`.
- Полные проверки: сервер — `npm run typecheck && npm test`; клиент — как выше. Владелец — main session (`/verify`).
- E2E через compose + Mailpit и visual-qa — по плану, этап 5.

## Refinements

- **R1 (2026-12-09, согласовано).** `GET /listings` удаляется целиком вместо
  лимита 50: UI его не вызывает. B1 удаляет роут, контроллер, сервисный метод и
  тесты; F2 удаляет `listingService.getListings` и его строку в `http-reads.test.ts`;
  B2 переводит CI (`compose-integration`) и `deploy-production.sh` на `/api/health`.
  `POST /listings` не меняется. Ответ на `GET /listings` — 404 через API fallback.
- **R2 (2026-12-09, по итогам волны 1).** Принятые уточнения реализации B4/B2:
  - дополнительные коды: `404 USER_NOT_FOUND` на resend; 500-коды
    `EMAIL_VERIFICATION_FAILED`, `VERIFICATION_RESEND_FAILED`,
    `PASSWORD_RESET_REQUEST_FAILED`, `PASSWORD_RESET_FAILED`,
    `EMAIL_VERIFICATION_CHECK_FAILED`; глобальные `413 PAYLOAD_TOO_LARGE`,
    `400 INVALID_JSON`, `500 INTERNAL_ERROR`;
  - verify и reset считаются раздельными счётчиками по 20/час на IP;
  - `EmailTokens.tokenHash` — sha256 hex; выпуск нового токена гасит старые через `usedAt`;
  - до B5 JWT содержит весь own DTO; B5 сокращает payload до `{user:{id,name}, ver}`;
  - **B5 дополнительно** переводит `PATCH /users/:userId` на own DTO
    (`ownUserService`), чтобы ответ содержал `role` и `emailVerifiedAt`, и
    увеличивает `tokenVersion` в `passwordService.updatePassword`.
- **R3 (2026-12-09, по ревью волны 1).** Добавлено в задачи волны 2:
  - **F3:** клиент не разлогинивает при `429` на `/tokens/refresh` (повтор после
    `Retry-After`, сессия сохраняется); тест на это. Серверный лимит refresh не меняется.
  - **F3:** чекбокс согласия — блокер релиза: без F3 регистрация отвечает `400 CONSENT_REQUIRED`.
    Серверные изменения волны 1 не выкатываются без F3.
  - **B5:** `CHAT_ERROR` для rate limit содержит `receiverId` и `requestId` исходного
    сообщения (разбор до проверки лимита), чтобы клиент снял состояние «отправляется».
  - **B5:** refresh-обработчик выносится из `tokensRouter` в контроллер; удалённый
    пользователь с валидной cookie получает `401` вместо `501`.
  - **B3:** роль Admin читается только из БД, никогда из `res.locals.user`.
  - **F4:** убрать моки `GET /api/listings` и `POST /api/listings/filters` из
    `client/scripts/optimization-profile/`.
- **R4 (2026-12-09).** Заголовки безопасности страницы. `helmet` в Express ставит
  заголовки только на ответы `/api`, `/ws`, `/images`; HTML приложения отдаёт nginx
  клиентского контейнера (в dev — Vite) без HSTS, `X-Frame-Options`, `nosniff`,
  `Referrer-Policy` и CSP. Отключение CSP в `helmet` ничего не защищало и не ломало.
  Новая задача **B6** (волна 2):
  - `client/nginx.conf`: `add_header … always` для `Strict-Transport-Security`
    (`max-age=31536000; includeSubDomains`), `X-Content-Type-Options: nosniff`,
    `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`,
    `Cross-Origin-Opener-Policy: same-origin` на HTML и статику; повтор в `location`
    с собственными `add_header` (nginx не наследует их).
  - CSP для HTML: `default-src 'self'`; `script-src`, `img-src`, `connect-src`,
    `style-src`, `frame-src` с явными источниками Яндекс Карт, снятыми в браузере;
    `connect-src` включает `wss:` своего хоста; без `'unsafe-eval'`. Сначала
    `Content-Security-Policy-Report-Only`, после проверки visual-qa — боевой заголовок.
  - `server/src/app.ts`: оставить `helmet` с `contentSecurityPolicy: false` для JSON API,
    исправить комментарий (CSP страницы задаётся в nginx).
  - Проверка: `curl -I` по `/`, `/listings/1`, `/assets/*`, `/verify-email`; карта на
    странице объявления и поиска работает, в консоли нет CSP-нарушений.
  - При раздельном хостинге (см. обсуждение CORS) `Cross-Origin-Resource-Policy` на
    `/images` нужно ослабить до `same-site`/`cross-origin` — не в MVP.
  - **Уточнение R4 (2026-12-09).** Express тоже отдаёт страницу: `express.static(dist)` и
    `app.get('/*')` → `dist/index.html` (режим `npm start` с собранным клиентом без nginx).
    Там HTML получает заголовки `helmet`, но без CSP, поэтому фраза выше «отключение CSP
    ничего не ломало» верна только для compose/nginx и dev/Vite. B6 дополнительно:
    - та же CSP-политика ставится на ответы `express.static(dist)` и SPA-fallback
      (через `helmet.contentSecurityPolicy` только на этих маршрутах); JSON API, `/images`,
      `/ws` остаются без CSP;
    - политика задаётся один раз в `server/src/configs/csp.ts`; в `nginx.conf` — та же
      строка, а тест сервера читает `client/nginx.conf` и сверяет директивы, чтобы
      две копии не разошлись;
    - `Report-Only` → боевой режим переключается одновременно в обоих местах;
    - проверка: `curl -I` по `/` и `/assets/*` при `npm start` без nginx.
- **R5 (2026-12-09, по итогам волны 2).** Принятые уточнения реализации:
  - **Refresh:** `401` без тела (плохая/отсутствующая cookie) или `401 {code:'SESSION_REVOKED'}`
    (нет `ver`, устаревший `ver`, удалённый пользователь), cookie очищается в обоих случаях;
    сбой сервера — `500 SESSION_REFRESH_FAILED` вместо `501`.
  - **Аккаунт:** доп. коды `404 USER_NOT_FOUND`, `500 PASSWORD_CHANGE_FAILED`,
    `500 ACCOUNT_DELETE_FAILED`. Новый лимит `accountSettings`: 5 запросов за 15 минут на
    пользователя, общий для `PATCH /users/me/password` и `DELETE /users/me` — защита от подбора
    текущего пароля с украденным access-токеном.
  - **WS:** сбой БД при upgrade → `500`, не `401`. Отозванная сессия закрывается кодом `4001`
    (`Session revoked`). Без `PUBLIC_URL` (dev) Origin не проверяется, предупреждение в лог.
  - **Listings:** админ, который сам владелец, при возврате в `active` проходит проверку email
    как владелец; чужое объявление админ возвращает без неё. `500` коды `LISTING_UPDATE_FAILED`,
    `LISTING_STATUS_UPDATE_FAILED`, `LISTING_DELETE_FAILED`.
  - **CSP:** `connect-src 'self'` покрывает WebSocket того же хоста (CSP3), явный `wss:` не
    добавляется; Safari < 15.4 не поддерживается для WS под CSP. Заголовки nginx подключаются
    сниппетом только в локациях страниц; `/api`, `/ws`, `/images` получают заголовки от `helmet`.
  - **Клиент:** `429` на refresh при старте приложения тоже не разлогинивает: один повтор после
    `Retry-After` (≤30 с), при повторном `429` — пользователь гость и ненавязчивое уведомление.
