# MVP progress

План: `docs/mvp-plan.md`. Контракт: `docs/mvp-contract.md` (согласован 2026-12-09, уточнения R1–R3).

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
