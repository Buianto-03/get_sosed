# Server notes

Full rules: `server/ARCH.md` (read it before non-trivial server changes). Key points:

- Flow: `router → middleware → controller → service → models` (listings go
  through `repositories/listingRepository.ts`). Routes only wire middleware and
  controller handlers; no business logic or queries in routes.
- `src/container.ts` is the only place that creates instances. Modules export
  classes or factories with `export =`, never instances. Dependencies (models,
  services, `fs`, `bcrypt`, secrets) come through constructor parameter
  properties (`private readonly`) or factory arguments; add a new dependency to
  the constructor and the container. Inside `src/`, `process.env` is read only
  in `server.ts`, `configs/env.ts`, `configs/cookiesConfig.ts` and the container.
- Controllers adapt HTTP: parse path ids with `validation/ids.ts`, read
  `res.locals.user`, call services. Handlers are arrow-function class fields
  wrapped in `asyncHandler(handler, { code, message, log })`: no `try/catch`,
  no allowlists; just `throw`. Only `SessionController.refresh`,
  `HealthController.getHealth` and `AuthController.logout` handle errors
  themselves; keep their special flow (refresh clears the cookie on
  `SESSION_REVOKED`).
- Services are PascalCase classes with instance methods, no Express `req`/`res`.
  Services parse request bodies themselves; shared parsers (pagination, the
  listing body, `removePhotoIds`) live in `src/validation/`.
- Errors: throw `AppError` (status + stable code like `USER_NOT_FOUND`). A 4xx
  `AppError` is public; anything else is logged and answered with the handler's
  fallback `{ code, message }` (status 500, or the `AppError` 5xx status). Never leak internal messages, SQL, or stacks.
- Take the acting user's ID only from verified auth context; enforce permissions
  in services.
- Transactions for related writes; stable ordering with a unique tie-breaker
  (`createdAt DESC, id DESC`); explicit response fields; no password hashes.
- Files: validate uploads, server-generated names. Photos go through
  `PhotoStorage`/`ImageProcessor`/`ListingPhotoService`; track the operation's
  files in a `FileChangeSet` (`rollback()` on failure, `commit()` after the
  transaction) so replaced files are deleted only after commit.
- Listing access (owner/admin, activation needs a verified email) is decided by
  `ListingAccessPolicy`, not inline in services.
- WebSocket: `ws/connection.ts` composes `ConnectionRegistry`,
  `RevocationCache`, `MessageRateLimiter` and `chatActionHandlers` and runs the
  connection lifecycle (heartbeat, dispatch, rate-limit and generic
  `CHAT_ERROR` replies); the chat protocol is documented in `docs/README.md`.
- Update `docs/openapi.yaml` with any HTTP contract change.
- Migrations, seeders, and Sequelize CLI config stay JavaScript; app code is
  strict TypeScript. Run commands from `server/`.

Checks: `npm run typecheck`, `npm run lint`, `npm test` (builds first).
