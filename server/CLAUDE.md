# Server notes

Full rules: `server/ARCH.md` (read it before non-trivial server changes). Key points:

- Flow: `router → middleware → controller → service → models`. Routes only wire
  middleware and controller handlers; no business logic or queries in routes.
- Controllers adapt HTTP: read params and `res.locals.user`, check access, call
  services, map errors to statuses. Handlers are arrow-function class fields.
- Services are PascalCase classes with instance methods, no Express `req`/`res`.
  Dependencies (models, other services) come through constructor parameter
  properties (`private readonly`); export the instance with `export =`.
- Expected errors: throw `AppError` (status + stable code like `USER_NOT_FOUND`);
  never leak internal messages, SQL, or stacks in 500 responses.
- Take the acting user's ID only from verified auth context; enforce permissions
  in services.
- Transactions for related writes; stable ordering with a unique tie-breaker
  (`createdAt DESC, id DESC`); explicit response fields; no password hashes.
- Files: validate uploads, server-generated names, delete replaced files only
  after commit, clean up own files on failure.
- Update `docs/openapi.yaml` with any HTTP contract change.
- Migrations, seeders, and Sequelize CLI config stay JavaScript; app code is
  strict TypeScript. Run commands from `server/`.

Checks: `npm run typecheck`, `npm test` (builds first).
