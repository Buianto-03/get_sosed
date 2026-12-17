# Server Architecture

The server uses Express for HTTP, Sequelize with PostgreSQL for persistence, and WebSocket for real-time chat. The usual HTTP request flow is `app -> router -> middleware -> controller -> service -> database models` (listing services query through a repository); results return through the controller as an HTTP response. `src/container.ts` creates every instance and wires these layers together (see Dependencies and Structure).

- `server/src/configs/`: runtime settings shared by application modules, such as JWT expiration options and cookie settings. `configs/env.ts` checks required variables (`assertEnv`) and builds the typed `AppConfig` (`loadConfig`) that the container passes on. Keep request handling and business operations out of configuration modules. `server/config/database.js` separately defines Sequelize connection settings for development, test, and production using environment variables.
- `server/src/router/`: associate HTTP methods and paths with middleware and controller methods. Define middleware order here: authenticate, parse uploads when needed, then invoke the controller. Keep business operations and database queries in services rather than adding them to route handlers.
- `server/src/middlewares/`: reusable request checks and preparation, such as access/refresh token verification and upload parsing/error handling. Call `next()` to continue or send an error response to stop processing. Authentication exposes the verified user through `res.locals.user`; uploaded files are available through `req.file` or `req.files`.
- `server/src/controllers/`: adapt HTTP requests to service calls. Read request parameters and authenticated-user context, validate request identifiers and access to the requested resource, call services, and translate results into HTTP responses. Controllers throw `AppError` (or let service errors propagate) instead of building error responses; `asyncHandler`/`sendHttpError` translate errors into HTTP responses (see Error Handling). Pass services through constructors as described in the Dependencies and Structure section. Keep database queries, image processing, and multi-step business operations in services.
- `server/src/validation/`: pure input parsers without Express or database access. Controllers call them for path parameters (`ids.parseResourceId` accepts decimal ids from 1 to 2147483647 and returns `null` otherwise) and answer an invalid id with the route's not-found or forbidden error before calling a service. Request bodies and query values are parsed by services, so callers cannot bypass the checks (the one exception is the `query` type check in `ListingController.getTagsBySearch`, which answers `400 INVALID_TAG_QUERY`). Most services parse their own bodies (signup, profile, password, status); the shared parsers live here: `pagination` holds the page, limit and cursor parsers, `listingInput` the listing body and `removePhotoIds` parsers.
- `server/src/service/`: implement application operations and business validation, query models, coordinate transactions, and manage related file operations. Examples include publication, registration, profile updates, filtering, and favorites. Accept ordinary arguments and return data or throw errors; do not depend on Express `req`/`res` or send HTTP responses. Enforce operation-specific invariants here so callers cannot bypass them.
- `server/src/repositories/`: Sequelize queries behind a domain interface, without input validation or response shapes. Only listings have one: `ListingRepository` owns the shared read includes, the listing collection queries, the tag catalog and existence queries, listing creation and the row lock. `ListingService`, `PublishListingService` and `ListingManagementService` query listings through it; the management and publication services still write locations, tag links, photos and likes through their models, and `LikeService`, `AccountService` and other services stay on models. `service/listingFilters.ts` is a pure helper that turns the public filter body into `where` clauses.
- `server/src/utils/`: focused helper functions: `AppError`, the HTTP error translation (`asyncHandler`, `sendHttpError`), token user parsing, and low-level JWT signing (`createTokenGenerator`, used by `SessionService`). Keep HTTP handling and complete business workflows out of utilities; workflows belong in services.
- `server/src/types/`: shared types. `auth.ts` holds the token user, authenticated Express responses and `GenerateTokens`; `config.ts` holds `AppConfig`; `errors.ts` holds the handler `ErrorFallback`; `http.ts` holds `ApiRequest`, the controller request type whose body is untrusted and may be missing. Validate JWT user data with `utils/getTokenUser.ts` before assigning it to typed response locals or passing it to a WebSocket connection. Keep unknown extra token fields intact for existing sessions.
- `server/db/models/`: Sequelize models defining persisted entities and their associations; services use them to read and write PostgreSQL data. `server/db/migrations/` contains versioned schema changes and required data migrations. `server/db/seeders/` supplies initial or demonstration data.
- `server/src/ws/`: WebSocket server creation, authenticated HTTP upgrade for `/ws`, connection lifecycle, and chat events. Persist messages so history survives reconnects. Keep transport concerns here and place reusable business operations in services.
  - `wsServer.ts` creates the `ws` server and `upgrade.ts` authenticates the `/ws` upgrade.
  - `connection.ts` (`createChatConnections`) composes the modules below, one set per call, and exposes `{ connect, closeAll, closeUserConnections }`. `connect` checks recent revocations, registers the socket, runs the heartbeat, parses each message, applies the rate limit, dispatches by `type` and answers handler failures with a generic `CHAT_ERROR` that echoes the handler's `state` (`receiverId`, `requestId`).
  - `socketUtils.ts`: `send` (only to open sockets), `closeSocket` (close, then `terminate` after 2000 ms) and `closeRevokedSocket`, the single owner of close code `4001` and reason `Session revoked` (used by `connect` and `ConnectionRegistry`).
  - `revocationCache.ts` (`RevocationCache`): the latest revocation per user for 60 s, at most 1000 entries, so a socket whose upgrade check straddled a revocation is closed on `connect`; `RevocationCache.isRevoked` is the shared version comparison (`null` revokes every session).
  - `connectionRegistry.ts` (`ConnectionRegistry`): open sockets per tab; `SET_USERS` broadcasts, delivery to user sockets, closing revoked sessions (`4001`) and shutdown (`1001`).
  - `messageRateLimiter.ts` (`MessageRateLimiter`): per-connection sliding window, used only for `ADD_MESSAGE`.
  - `chatActionHandlers.ts` (`createChatActionHandlers`): the `GET_HISTORY_PAGE`, `INITIALIZE` and `ADD_MESSAGE` handlers and the message parsing helpers. A handler sets `ctx.state` before its first await so failures echo the request identifiers; unknown types (including inherited property names) get no response.
- `server/src/app.ts`: compose middleware, API routers, static files, SPA fallback, and HTTP/WebSocket integration. Unknown API and infrastructure paths must receive their appropriate status rather than the SPA document.
- `server/src/container.ts`: the composition root; it creates all services, controllers, middlewares, routers and WebSocket modules and returns the HTTP server.
- `server/src/server.ts`: load and check the environment, build `AppConfig`, create the container, listen on the configured port (default `3000`) and shut down gracefully.

## TypeScript and Running the Server

Application code and Sequelize models use TypeScript with `strict` enabled. The Sequelize CLI configuration, existing migrations, and seeders remain JavaScript. Models are explicitly registered in `db/models/index.ts` and share ID and timestamp definitions from `commonAttributes.ts`. These retain Sequelize's autogenerated metadata, including its removal of the generated ID from the many-to-many join model. TypeScript builds the application, models, and database configuration into `server/build`. `server/dist` remains the client build. Paths to public files and the client build are resolved relative to the server working directory, as are uploaded files and Sequelize CLI configuration; run the server commands from `server/`.

Use `npm run dev` to run the source with automatic restarts, `npm run typecheck` to check TypeScript, `npm run lint` to run ESLint, and `npm run build` followed by `npm start` to run the compiled server. `npm test` builds first and runs the Node test suite against compiled application modules. The Docker image builds the server before starting it.

Services use typed CommonJS imports (`import db = require('../../db/models')`) and model dependency types such as `typeof db.User`, preserving Sequelize's query and result types. Constructor parameter properties store these injected dependencies as `private readonly` fields.

Controllers use the imported service classes as their dependency types (`private readonly listingService: ListingService`, or `Pick<SessionService, 'isSessionCurrent'>` when only part of a service is needed), rather than duplicating service method signatures in interfaces. These imports are type-only and are removed from the compiled output. The dependencies remain injected through constructor parameter properties.

For example, `PATCH /api/users/:userId` passes through access-token verification and photo-upload parsing, then `UserController.patchUser` verifies ownership and calls `profileService.editProfile`. The service validates fields, processes the photo, and updates the database; the controller returns the updated user, and `asyncHandler` turns a thrown error into the HTTP error response.

Authentication routes delegate to `AuthController`. Login credential checks and database reads belong to `LoginService`; registration belongs to `SignupService`; email verification and password reset belong to `EmailAuthService` with `EmailTokenService` and `MailService`. The own-user response (`role`, `emailVerifiedAt`) is built only by `OwnUserService`. Logout currently only clears the cookie and does not need a service.

Sessions:

- `SessionService` is the only place that signs access and refresh tokens. The payload is `{user:{id,name}, ver}`, where `ver` is `Users.tokenVersion`. Token lifetimes come from `configs/tokenTtl.ts`.
- `SessionController` handles `GET /api/tokens/refresh`: it rejects tokens without `ver`, with a stale `ver`, or for a deleted user with `401 SESSION_REVOKED` and clears the cookie.
- `PasswordService.updatePassword` is the only place a password changes. It increments `tokenVersion` under a row lock and, after commit, signals `SessionService.notifySessionsRevoked`; the composition root (`src/container.ts`) subscribes `closeUserConnections` from `ws/connection.ts` with `SessionService.onSessionsRevoked`, and that closes that user's older sockets with code `4001`. Password change (`notifyAfterCommit: false`) signals from `AccountController` once the response with the new refresh cookie has been sent (`res.once('close')`), so the current tab's socket recovery refreshes with the new cookie instead of being revoked. Services never import WebSocket code.
- The WebSocket upgrade checks `Origin` against `PUBLIC_URL`, then the refresh cookie and `ver` against the database.
- Access tokens are not checked against the database; a revoked session keeps a valid access token until it expires.
- Account settings (`PATCH /api/users/me/password`, `DELETE /api/users/me`) belong to `AccountController` and `AccountService`; account deletion removes files only after commit.
- Role checks (Admin) read `Roles.name` from the database for the acting user, never from token or `res.locals.user`.

Rate limits live in `middlewares/rateLimit.ts`; the container calls `createRateLimiters()` once (in-memory stores, per process). Keyed by IP for anonymous endpoints and by the authenticated user ID after `verifyAccessToken`. Correct client IPs depend on `TRUST_PROXY_HOPS` matching the proxy chain.

## Code Style

### Naming

- Use PascalCase for classes: `UserController`, `UserService`.
- Use camelCase for functions, methods, and variables.
- Name files in camelCase with their responsibility: `userController.ts`, `userService.ts`.
- Prefix boolean names with `is`, `has`, `can`, or `should`: `isValid`, `hasPhoto`.
- Use plural names for collections: `users`, `listingIds`.
- Prefer descriptive names such as `error`, `transaction`, and `listing` over `e`, `t`, and generic `item` when the entity is known.
- Name operations with a verb and the relevant entity: `getUserSummary`, `publishListing`, `updateProfile`.

### Variables and Functions

- Use `const` by default and `let` only for reassignment. Do not use `var`.
- Name constructor parameters after the dependency: `userService` rather than generic `service`.
- Declare controller handlers as arrow-function class fields to preserve `this` when passed to Express.
- Use regular class methods for ordinary service methods.
- Prefer early returns to unnecessary nesting.

### Asynchronous Code

- Prefer `async/await` over `.then()` chains.
- Do not add `async` unless the function uses `await` or intentionally needs to turn thrown errors into promise rejections.
- Await promises, return them to the caller, or explicitly handle their rejection. Do not leave unhandled promises.
- Do not use `forEach(async ...)`; use `for...of` for sequential work or `Promise.all` for independent operations.
- Run operations concurrently only when they are independent and failure handling accounts for operations that may still complete.
- Name caught errors `error`; use `catch {}` when the error value is unnecessary.
- Do not silently suppress failures. If failure is intentionally tolerated, document the reason and provide the appropriate fallback or logging.

## Error Handling

- Services throw errors; the HTTP layer translates them into responses.
- Services create expected application errors with `utils/appError.ts` (`AppError`), which carries a status, code, and message.
- Wrap each controller handler in `utils/asyncHandler.ts`: `name = asyncHandler(async (req, res) => {...}, { code, message, log })`. The handler contains no `try/catch`; it sends success responses and `throw`s errors, including early failures such as an invalid id (`throw new AppError(404, ...)`). `asyncHandler` passes any thrown value to `utils/sendHttpError.ts`.
- `sendHttpError` applies one rule. An `AppError` with a 4xx status is public: it is sent with its own status, code, and message and is not logged. Everything else (ordinary errors, non-`Error` values, `AppError` 5xx) is logged with `fallback.log` and answered with `{ code: fallback.code, message: fallback.message }`; the status is the `AppError` 5xx status or 500. If headers were already sent, it only logs. Every error body is `{ code, message }`.
- Do not keep expected-error allowlists in controllers. Throw an `AppError` 4xx only for errors safe to show to the client; give each handler its own fallback code. Handlers with special error flow (`SessionController.refresh`, `HealthController.getHealth`, `AuthController.logout`) may handle errors themselves.
- Give expected application errors stable codes, such as `USER_NOT_FOUND` or `EMAIL_ALREADY_EXISTS`, and map them to appropriate HTTP statuses.
- Do not return internal error messages, SQL, or stack traces in `500` responses. Return a generic message and log unexpected error details on the server without exposing credentials or tokens.
- Preserve the original error or its cause when translating errors; do not replace useful diagnostic context with an unrelated generic exception.

## Authorization and Access Control

- Read the acting user's ID from verified authentication context, never trust a client-supplied user ID as proof of identity.
- Check permission to read, modify, or delete each protected resource. Knowing its ID does not grant access.
- Pass the acting user's ID to services when an operation requires authorization, and enforce operation-specific permissions there so another caller cannot bypass them.
- `service/listingAccessPolicy.ts` (`ListingAccessPolicy`) decides who may edit, change the status of, or delete a listing: only the owner edits, the owner or an admin changes the status or deletes, and an owner needs a verified email to activate. It queries the admin role through `RoleService` and the email state only when the decision depends on them. `ListingManagementService` calls it inside its transaction on the locked row (and checks ownership once before parsing an edit).

## Database Operations

- Use a transaction for related writes that must succeed or fail together, and pass the same transaction to every database operation participating in it.
- Enforce uniqueness and foreign-key constraints in the database rather than relying solely on application checks.
- Query only the fields needed for the operation and exclude password hashes from public responses.
- Use stable ordering and pagination for collection endpoints. Include a unique tie-breaker when sorting by a non-unique field.

## Own Listing Pagination

`GET /api/listings/mine` authenticates the request and selects the owner from `res.locals.user.id`. It uses keyset (cursor) pagination so deletions and new listings never shift pages. The optional `limit` query parameter is a positive integer, defaulting to `12` and at most `50`; the optional `cursor` is the opaque `nextCursor` of the previous response; `page` is ignored. Reject invalid scalar values, arrays, and malformed cursors with `400 { code: 'INVALID_PAGINATION', message: 'Invalid pagination parameters' }` before querying the database.

Return `{ items, total, limit, nextCursor }`. Sort by `createdAt` truncated to milliseconds `DESC, id DESC`; the next page holds rows strictly after the cursor pair `(createdAt, id)` in that order. Truncation keeps the cursor (a JS `Date` with millisecond precision) equal to the stored value. The cursor is base64url JSON `{ c, i }` built from the last returned row; it marks a position, so deleting that row does not break the next page. Read `limit + 1` rows to decide `nextCursor` (`null` on the last page). Apply the owner filter to the rows and to the separate `count` that gives `total`. Keep the row `LIMIT` inside the listings subquery Sequelize builds for the tag join, so joins do not cut rows.

## Public Listing Collections

`POST /api/listings/filters/page` accepts the existing listing filter body and
optional scalar positive integer query parameters `page` and `limit`. Defaults
are `1` and `8`, and the maximum limit is `50`. Invalid values or unsafe
offsets return `400 { code: 'INVALID_PAGINATION', message: 'Invalid pagination parameters' }` before a database query. The response is
`{ items, total, page, limit }`, with stable `createdAt DESC, id DESC` ordering,
distinct listing counts, the existing all-selected-tags filter, and the existing
location and listing response shape. Required location matching is applied
inside the paginated listing query before its row limit. Tag matches use a SQL
subquery instead of materializing an unbounded list of listing IDs in Node.

`GET /api/listings/fresh` accepts `limit` defaulting to and capped at `3`, with
the same strict positive scalar parsing. It returns a bounded listing array in
the same stable order and uses the shared author, location, photo, and tag
includes. Both routes are public. The former `GET /api/listings` and
`POST /api/listings/filters` are removed and answer `404 API_ROUTE_NOT_FOUND`.

Offset pagination does not provide a database snapshot across requests. Rows
inserted or deleted between page requests can shift offsets. Clients begin a
new query on filter changes and deduplicate rows by ID when appending pages.

## File Operations

- Validate file count, size, MIME type, and successful image decoding before accepting uploaded images.
- Generate stored file names on the server rather than using client-supplied names as storage paths.
- On failure, remove new files created by that operation without deleting files belonging to other operations.
- Delete replaced files only after the associated database changes commit successfully.
- Account explicitly for the fact that a PostgreSQL transaction does not roll back file-system changes.

The file code is split into adapters that services receive through their constructors:

- `service/imageProcessor.ts` (`ImageProcessor`) is the only module that runs `sharp`; it converts an upload to WebP and leaves decoding errors to the caller, which reports its own `AppError`.
- `service/photoStorage.ts` (`PhotoStorage`) is the only owner of stored photo paths, URLs, writes and removals under `public/images/`. It turns a stored URL back into a file path only when the URL belongs to the given listing or user.
- `service/listingPhotoService.ts` (`ListingPhotoService`) validates and converts listing uploads and saves them with their database rows, for both publication and editing.
- `service/fileChangeSet.ts` (`FileChangeSet`) collects the file changes of one operation. Register a new file with `trackCreated` before it is written and an obsolete one with `removeAfterCommit`; call `rollback()` when the transaction fails and `commit()` after it succeeds. Neither throws: a failed removal is logged with the operation's message and leaves an orphaned file.

## API Contracts

- `server/docs/openapi.yaml` documents the current HTTP API using OpenAPI 3.0.3. Update it alongside changes to routes, request validation, authentication, statuses, or response shapes. `server/docs/README.md` explains viewing the specification, current implementation limitations, and the separate WebSocket chat protocol.

- Use consistent HTTP statuses and a common error response shape with a stable error code and a safe message.
- Explicitly select response fields instead of returning unrestricted database model instances.
- Define consistently when absent values are represented by `null`, an omitted field, or an empty collection.
- Coordinate response contract changes with the client consumers.

## Dependencies and Structure

`src/container.ts` is the composition root and the only place that creates instances. `createContainer(config)` builds, in dependency order, the token generator, services, controllers, middlewares, routers, the WebSocket server, chat connections and the upgrade handler, subscribes chat connections to session revocations, and creates the HTTP server with `createApp`. `src/server.ts` loads `.env`, checks it with `assertEnv`, then imports the container (database models read the environment on import), builds the typed `AppConfig` with `configs/env.ts` `loadConfig`, and owns listening and graceful shutdown.

- Modules export classes or factories with `export =`, never instances. Services and controllers export their PascalCase class; middlewares with configuration or state (`createVerifyAccessToken`, `createVerifyRefreshToken`, `createRequireVerifiedEmail`, `createRateLimiters`), routers (`createListingRouter` and the others), `utils/generateTokens.ts` (`createTokenGenerator`), `ws/` (`createWsServer`, `createUpgradeHandler`, `createChatConnections`) and `app.ts` (`createApp`) export factories. Stateless helpers such as `handleUpload` stay plain exports.
- Implement server services as PascalCase classes with ordinary instance methods for application operations. Do not implement services as standalone workflow functions, plain objects of functions, or factory functions. Small pure helper functions may remain outside the class.
- Pass database connections, models, collaborating services and runtime modules that tests replace (such as `bcrypt`, `crypto` or `fs/promises`) through constructor parameters and store them as `private readonly` fields. Methods must use these instance dependencies. Import other modules only as types (`typeof db.User`, `OwnUserService`); application modules other than the container never import `db/models` or other services for their values. Only `PasswordService` uses `bcrypt`; other services hash and check passwords through `hashPassword`/`verifyPassword`. The exceptions to instance creation are `service/fileChangeSet.ts`, which holds the state of a single operation, so services construct it themselves, stateless helpers such as `service/listingFilters.ts` and the parsers in `validation/`, which services import directly, and the internal `ws/` modules (`ConnectionRegistry`, `RevocationCache`, `MessageRateLimiter`, `createChatActionHandlers`), which `createChatConnections` creates for its own state.
- Pass services to controller classes through constructor parameters and store them on the instance. Controller methods must use these instance dependencies instead of calling imported services directly. Routers receive controllers, middlewares and rate limiters as factory arguments and only wire them; keep their paths, methods and middleware order explicit.
- Within `src/`, read `process.env` only in `server.ts`, `configs/env.ts`, `configs/cookiesConfig.ts` and the container (which passes the environment to `MailService`). Other `src/` modules receive secrets and settings as constructor or factory arguments. Outside `src/`, `db/models/index.ts` and `config/database.js` also read the environment for the database connection.
- Mutable module state belongs inside a factory or instance, so each container (and each test) gets its own: for example each `createChatConnections` call creates its own `ConnectionRegistry` and `RevocationCache` (and each connection its own `MessageRateLimiter`), and each `createRateLimiters()` call creates new in-memory stores, so the container calls it once.
- Call service operations through their instance, such as `signupService.signup(body, file)`. Do not detach methods that use `this`.
- Tests construct classes and call factories directly with fakes (`new LikeService(like, user, userProfile, listing)`, `createVerifyAccessToken(secret)`) instead of replacing module singletons or environment variables. When a new dependency is needed, add it to the constructor or factory and to the container.
- Avoid circular dependencies between modules.
- Keep reusable business operations in services so HTTP controllers and WebSocket handlers use the same rules.
