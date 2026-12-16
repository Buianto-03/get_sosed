# Server refactor progress

План: `docs/server-refactor-plan.md` (согласован 2026-12-16).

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
- [ ] Этап 1. Composition root и экспорт классов (`refactor/server-composition-root`, `backend` Opus).
- [ ] Этап 2. Единая обработка ошибок HTTP (сначала контракт `docs/error-shape-contract.md`).
- [ ] Этап 3. Слой валидации входа.
- [ ] Этап 4. Изображения и файлы.
- [ ] Этап 5. Объявления: репозиторий, фильтры, политика доступа.
- [ ] Этап 6. WebSocket: разборка `connection.ts`.
- [ ] Этап 7. Документация и финальная проверка.
