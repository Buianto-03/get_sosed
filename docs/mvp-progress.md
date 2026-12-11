# MVP progress

План: `docs/mvp-plan.md`. Контракт: `docs/mvp-contract.md` (согласован 2026-12-09, уточнения R1–R5).

## 2026-12-11 — производительность UI и курсор «Моих объявлений»

Branch: `feature/essentials`; не запушено после `e0f9290`. Контракт: `docs/my-listings-cursor-contract.md` (согласован 2026-12-11).

### Done
- `bd378bc` — сокет чата: refresh сессии один раз за серию неудачных подключений (раньше — на каждую попытку, до лимита `refresh`), пауза до 30 с.
- Курсорная пагинация `GET /listings/mine` (`{items,total,limit,nextCursor}`, порядок `date_trunc(ms, createdAt) DESC, id DESC`): сервер `9a8d559`, `ecfcbba` (ревью: отдельная схема `ListingsPage` для каталога в OpenAPI, курсор до 1970 → 400, тест на `LIMIT` в подзапросе); клиент `6a1c53a`, `392c20f` (удаление без перезагрузки списка, автоподгрузка при удалении всех загруженных, счётчик не откатывается при гонке с «Показать ещё», без пустого состояния при ошибке автоподгрузки). Исполнители — `backend`/`frontend` (Sonnet), ревью — `reviewer` (Opus): блокер и should-fix исправлены.
- Проверки: клиент 409 тестов, lint, build, check:bundle; сервер typecheck, 202 теста.

### Not run
- Курсорный SQL на настоящем Postgres (Docker не запущен): проверен генератором запросов Sequelize и ревьюером по собранному SQL.

### Remaining
- [x] Курсор `/listings/mine` на Postgres (стенд `sosed-e2e`): 14 объявлений по 5 и по 1 — порядок `createdAt(ms) DESC, id DESC`, связки в одной миллисекунде и микросекундные различия, архивные в выдаче, удаление строки курсора ничего не пропускает, `total` после удаления, 400 `INVALID_PAGINATION` на мусор и даты до 1970, `limit` > max → 400. Аноним получает 403 (так у `verifyAccessToken` и в OpenAPI). В UI: 12 + «Показать ещё» → 13, без дублей, кнопка исчезает; удаление уменьшает счётчик. Скрипт: scratchpad `e2e/cursor-check.mjs`.
- [x] Фокус после удаления карточки — на «Мои объявления» (h2), проверено в Chrome. Причина: фон диалога оставался `inert` до пассивного cleanup, `focus()` секции игнорировался, и диалог уводил фокус на h1. `inert` теперь снимается в layout-cleanup (`7ebc7bd`), а `restoreDialogFocus` не перебивает фокус, поставленный страницей (`f47c8a5`).
- [x] Из ревью производительности: редактор берёт объявление из store (`7aa6fee`); миниатюры `decoding="async"`, сохранённые `loading="lazy"` (`981327d`, размер уже задан `aspect-ratio`); баннер email виден во время восстановления сессии по подсказке в `localStorage` — без сдвига (`66d4195`); `ListingManageActions` лениво только для владельца/админа (`38c2836`, новый чанк в `bundle-budget.json`; бюджет `ListingCreateRoute` поднят до 145216 — вырос общий `index`).
- Параллельная сессия закоммитила в эту ветку `e42969b`…`ecbdb1a` (perf: header/footer, фильтры, сессия, профиль). Клиент на `7ebc7bd`: 88 файлов / 421 тест, lint, build, check:bundle — OK. Не запушено.

## 2026-12-10 — этап 5 (e2e и visual-qa)

Branch: `feature/essentials` at `d70e64e` + этот журнал. Стенд: `docker compose -p sosed-e2e` (своя БД, Mailpit), `http://localhost:8082`; e2e-скрипт вне репозитория (scratchpad сессии).

### Done
- Docker: `nginx -t` OK; миграции 000001–000004 на чистой БД, `down` всех четырёх и повторный `up` — OK.
- Заголовки (`curl -I`): `/`, `/listings/1`, `/verify-email`, `/reset-password`, `/assets/*` — HSTS, nosniff, `X-Frame-Options`, COOP, CSP Report-Only от nginx; `/api`, `/images` — от `helmet`; токен-страницы `no-referrer`. Токен-страницы не пишутся в access log nginx, в логе API `token=[REDACTED]`.
- E2E по API (60 сценариев, все соответствуют контракту): согласие, письмо и verify (повтор, старый токен после resend, 429 resend); публикация до/после подтверждения; редактирование с `removePhotoIds`, 0 и >10 фото → 400; снятие/возврат и каталог; чужие PATCH/status/DELETE → 403; админ снимает и удаляет чужое, не редактирует; нет email/телефона в listings/fresh/top/filters/likes/диалогах; `GET /listings`, `GET /users` → 404; WS: Origin 403, `EMAIL_NOT_VERIFIED` с `requestId`, доставка сообщения; смена пароля: другая сессия 401, текущая продолжает, WS закрыт 4001 и переподключается; forgot/reset: одинаковый 202, письма нет для неизвестного адреса, 4001, старая сессия 401, повтор токена 400; удаление аккаунта: 204, нет строк, файлов, лайков; login 429 на 11-й попытке.
- Исправлено: `956726a` — клиентский nginx падал при старте раньше сервера (`host not found in upstream`), `depends_on: server` в обоих compose; `d70e64e` — runbook: на свежей БД `Roles`/`Tags` пустые, SQL админа давал `roleId = NULL`; добавлены проверка и сиды.
- visual-qa (Sonnet), 375/768/1280: блокеров нет, переполнения нет, фокус в диалогах удерживается; кнопки по ролям, архив, редактор, verify/forgot/reset, настройки аккаунта работают; ошибок JS и нарушений CSP в консоли нет.

### Not run
- Карта и CSP для Яндекс Карт (нет ключа в compose-сборке); mailto «Пожаловаться» (нет `VITE_SUPPORT_EMAIL` в compose-сборке); успешные смена пароля и удаление аккаунта в UI (проверены через API); не все экраны на 768/1280.

### Remaining
- [x] visual-qa should-fix: фокус после снятия/возврата — `a2182e4` (одна кнопка статуса, фокус возвращается после запроса); кнопка «Отправить письмо ещё раз» в ошибке `EMAIL_NOT_VERIFIED` публикации и редактирования — `ResendVerification` в `entities/session/ui`. Клиент после правок: 391 тест, lint, build, check:bundle — OK. Ошибка возврата объявления и чат по-прежнему отсылают к баннеру.
- [ ] Legal-тексты — заглушки (решение владельца).
- [ ] visual-qa nits: кнопки действий в профиле 36px; «Удалить» переносится строкой на 375/768; сдвиг баннера после resend; отступы футера на 375; «Загрузка...» без стилей; баннер успеха на `/sign-in` под полем; фокус в BODY на verify/reset после смены состояния; на `/reset-password` нет ссылки ко входу; «В избранное» на своих и архивных; «не найдено» объявления без стиля 404; пустое место в карточке профиля; диалог удаления объявления фокусирует крестик.
- [ ] `VITE_SUPPORT_EMAIL` в build args `compose.yaml` (dev) — по желанию.
- [ ] Остальное из записи волны 3: CSP перед боевым режимом, PR в `dev`, решения владельца.

## 2026-12-10 — волна 3

Branch: `feature/essentials` at `a70a02c` + коммиты ARCH.md и журнала; uncommitted: нет. Не запушено после `292fc7b`.

### Done
- F5 `479fddb`: смена пароля (новый токен и пользователь через `setSession`) и удаление аккаунта (`clearAuth`, переход на `/`, без `/auth/logout`) на странице редактирования профиля; API в `entities/session/api/accountService.ts`.
- F4 `2aac652`: общий `ListingEditor` для создания и редактирования (`removePhotoIds`, 1–10 фото), маршрут `/listings/:id/edit`, кнопки владельца/админа/«Пожаловаться», бейдж «Снято с публикации» и скрытые контакты, действия в профиле, мутации в `entities/listing`, R3 (моки профилировщика).
- `e492816`: бюджеты бандла для `ListingEditRoute` (новый), `ProfileRoute` (+5,7%), `ProfileEditRoute` (+5,8%); остальные маршруты не менялись.
- Ревью (`reviewer` Opus): блокеров нет. Исправлено:
  - `d9aa072` (F5): поля `readOnly` вместо `disabled`, фокус на поле с ошибкой, фокус на пароле в диалоге удаления.
  - `fd68071` (F4): один «Главное фото» при редактировании (`UploadArea` `mainSelectable`), нет перехода после размонтирования (создание и редактирование), сброс выдачи поиска после снятия/удаления, нет мелькания «не найдено» после удаления и жалобы у владельца при загрузке сессии, 404 на удаление = удалено, тесты геокодера и перезагрузки «мои объявления».
  - `a70a02c` (server): при смене пароля сокеты закрываются после отправки ответа с новой cookie (`res.once('close')`), иначе refresh по 4001 мог уйти со старой cookie и разлогинить; сброс пароля по письму не изменён.
- `client/ARCH.md`: раздел «Управление объявлениями и настройки аккаунта», `user` без email, `ListingEditRoute` в списке роутера.
- Агенты: F4 — `frontend` Opus (связанные модули: редактор, фото, инвалидация); F5 — `frontend` Sonnet; ревью — `reviewer` Opus. Worktree агентов создались от `dev` (`d3c0af8`): F4 перешёл на `feature/essentials` сам, F5 перебазирован после первого прохода.

### Checks
- client: `npm test` — 390/390; `npm run lint` (FSD) — OK; `npm run build` — OK; `check:bundle` — OK (на `fd68071`; `d9aa072` проверен агентом).
- server: `npm run typecheck` — OK; `npm test` — 197/197.
- Not run: visual-qa новых экранов (редактор, кнопки управления, настройки аккаунта, 375/768/1280); реальная смена пароля с открытым WS в браузере; e2e; всё «Not run» волны 2.

### Remaining
- [x] Тест, что поля форм аккаунта `readOnly` во время запроса — `983db0d`.
- [x] 404 при снятии/возврате = объявление удалено (карточка уходит, страница объявления закрывается) — `c005354`.
- [x] `listingSchema.status` обязателен — `75134a2` (сервер отдаёт полную модель во всех ответах). Клиент: 395 тестов, lint, lint:ts — OK.
- [ ] Переименование `features/listing-create` (`listing-editor` + `listing-manage`) — позже.
- [ ] Перед боевым CSP: Яндекс Карты (`'unsafe-eval'`, JSONP), WS в Safari < 15.4.
- [ ] Этап 5: nginx/curl в Docker, миграции 000003/000004, e2e с Mailpit, visual-qa, финальный журнал.
- [ ] Push `feature/essentials`, PR в `dev`.
- [ ] Деплой: все перелогинятся (токены без `ver`); `PUBLIC_URL` = origin браузера; миграции до старта сервера.
- [ ] Решения владельца: SMTP + SPF/DKIM, домен и `PUBLIC_URL`, тексты legal, 152-ФЗ, хранилище бэкапов, админ, удаление `cors`.

## 2026-12-09 — волна 2

Branch: `feature/essentials` at `c78300b`; uncommitted: только этот журнал.

### Done
- B6 `edd28ae`: заголовки безопасности и CSP (Report-Only) для страниц; политика в `server/src/configs/csp.ts`, nginx-сниппеты только в локациях страниц, тест сверяет копии.
- B3 `2a1fbd0`: `status` объявления, `PATCH`/`PATCH status`/`DELETE`, админ по роли из БД, публикация требует подтверждённый email, UUID-имена фото, блокировка строки.
- B5 `03b55ff`: `tokenVersion` и отзыв сессий, `SessionService`/`SessionController`, WS Origin + ver, закрытие 4001, `PATCH /users/me/password`, `DELETE /users/me`, каскады FK (миграция 000004), own DTO в `PATCH /users/:id`.
- F3 `ee404de`: страницы verify/forgot/reset, согласие при регистрации (снимает блокер деплоя волны 1), баннер подтверждения, 429 на refresh не разлогинивает (в т.ч. при старте), `EMAIL_NOT_VERIFIED` в публикации и чате.
- Интеграция `2fec170`: лимит `accountSettings` (5/15 мин на пользователя), ARCH.md (сессии, роли, лимиты), openapi и README, контракт R5.
- Ревью (`reviewer` Opus): блокеров нет. Исправлено:
  - `adf9b94` (server): `Referrer-Policy: no-referrer` и маскировка `token=` в логах nginx и morgan (M1); запоминание отзыва для WS, подключившегося во время проверки (L1); лимит WS только на `ADD_MESSAGE` (L4); док про origin = `PUBLIC_URL` (L6).
  - `c78300b` (client): при 4001/неудачном upgrade — refresh, при 401 — выход без переподключений (M2); токен убирается из URL (M1); обновление `emailVerifiedAt` после verify при холодной загрузке (L2); `clearAuth` после сброса пароля (L3); общий текст `EMAIL_NOT_VERIFIED` (L7).
- Агенты: B3, B6, F3, правки — Sonnet; B5 — `backend` Opus; ревью — `reviewer` Opus.

### Checks
- server: `npm run typecheck` — OK; `npm test` — 197/197.
- client: `npm test` — 313/313; `npm run lint` (FSD) — OK; `npm run build` — OK; `check:bundle` — OK.
- Not run: Docker был выключен — нет `nginx -t`, сборки образа и `curl -I` заголовков; миграции 000003/000004 на реальной БД; e2e; реальные коды закрытия WS в браузере; visual-qa баннера и новых страниц (375/768/1280).

### Remaining
- [ ] Перед переключением CSP в боевой режим: проверить в браузере Яндекс Карты (`'unsafe-eval'`, JSONP в `script-src`), WS в Safari < 15.4 (L5).
- [x] Волна 3: F4, F5 — см. запись 2026-12-10.
- [ ] Этап 5: nginx/curl в Docker, миграции, e2e с Mailpit, visual-qa, финальный журнал.
- [ ] Деплой: все пользователи перелогинятся (токены без `ver`); `PUBLIC_URL` должен совпадать с origin браузера; миграции до старта сервера.
- [ ] Решения владельца: SMTP + SPF/DKIM, домен и `PUBLIC_URL`, тексты legal, 152-ФЗ, хранилище бэкапов, админ, удаление `cors`.

## 2026-12-09 — T0, T1, волна 1

Branch: `feature/essentials` at `681755f` + коммит интеграции волны 1; uncommitted: нет.

### Done
- T0: удалён `client/123.ts`, ссылки CLAUDE.md и skills переведены на `mvp-*`, исключения в `.gitignore`, установлены `nodemailer`, `@types/nodemailer`, `express-rate-limit`, `helmet`.
- T1: контракт согласован; R1 — `GET /api/listings` удалён целиком.
- B1: публичные ответы без email/телефона (listings, likes, диалоги); удалены `GET /api/users`, `GET /api/listings`, `POST /api/listings/filters`; `LISTING_NOT_FOUND`; стабильный top; миграция индексов и уникальности лайков.
- B2: helmet, без cors, trust proxy, лимиты тела, глобальный обработчик ошибок, проверка env, graceful shutdown, TTL 15m/30d, `/api/health`, WS heartbeat и лимит сообщений, nginx-заголовки, Mailpit, CI/deploy на health, `backup.sh`, runbook.
- B4: подтверждение email, resend, forgot/reset, rate limit, `requireVerifiedEmail` (ещё не подключён), own DTO с `role` и `emailVerifiedAt`, согласие при регистрации, email в нижнем регистре, миграция `EmailTokens`.
- F1: страница ошибки с перезагрузкой при ошибке чанка, `/privacy` и `/terms`, футер на мобильных, meta/OG, robots.txt.
- F2: клиентские схемы без `listing.user.email`, `status` опционален, удалены `getListings`/`getFilteredListings`.
- Интеграция: `openapi.yaml`, `ARG VITE_SUPPORT_EMAIL` в Dockerfile, live-скрипт, health по ARCH DI, миграция индексов в транзакции, токены писем не пишутся в access log nginx, порядок первого деплоя в runbook.
- Агенты: B1, B2, F1, F2, openapi — `backend`/`frontend` Sonnet; B4 — `backend` Opus; ревью — `reviewer` Opus.

### In progress
- Нет.

### Checks
- server: `npm run typecheck` — OK; `npm test` — 152/152.
- client: `npm test` — 271/271; `npm run lint` (FSD) — OK; `npm run build` — OK; `check:bundle` — OK.
- Not run: миграции и e2e против БД (нужна отдельная БД, этап 5); `redesign-live.cjs` (ручной, упрётся в rate limit signup/login); visual-qa футера на мобильных (этап 5); docker compose config для `compose.ci-images.yaml`.

### Remaining
- [ ] Волна 2: B3, B5 (+R2, R3), F3 (+R3), B6 (R4: заголовки безопасности и CSP страницы в nginx).
- [ ] Волна 3: F4 (+R3), F5.
- [ ] Этап 5: полные проверки, reviewer, e2e с Mailpit, visual-qa, финальный журнал.
- [ ] Решения владельца: SMTP + SPF/DKIM, домен и `PUBLIC_URL`, тексты legal, 152-ФЗ, хранилище бэкапов, админ.

### Decisions
- Каждая задача — отдельный коммит; агенты работают в worktree, коммиты переносятся cherry-pick — по просьбе пользователя.
- Серверные изменения волны 1 не деплоятся без F3 (согласие при регистрации) — main session.
- Старые несогласованные форматы ошибок (`{error}`, 501 на refresh) вне MVP, кроме refresh в B5 — main session.
- Пароль ограничен 72 символами, не байтами (как в контракте); не изменено.
- Неиспользуемый пакет `cors` пока не удалён — ждёт решения пользователя.
