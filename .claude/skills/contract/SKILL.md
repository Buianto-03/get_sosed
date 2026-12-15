---
name: contract
description: Draft or update a client/server contract in docs/<topic>-contract.md before implementing a change that touches both packages (new endpoint, DTO or error code change, WebSocket event). Use when a task needs the frontend and backend to agree on an interface.
---

# Client/server contract

Use `docs/mvp-contract.md` as the reference for tone and density. The topic is
the skill argument (kebab-case); ask for it if missing.

1. Read the relevant code on both sides first: routers, controllers, services
   and `server/docs/openapi.yaml` on the server; the entity `api/` and
   `model/` (Zod schemas) on the client. Note what already exists so the
   contract changes only what is needed.
2. Write `docs/<topic>-contract.md` with these sections, terse and concrete:
   - **Scope** — what the change delivers and explicitly what it does not.
   - **Ownership** — main session (contract, integration), `backend` and
     `frontend` assignments with owned paths, `reviewer`, `visual-qa` if UI.
     State the sequencing for any shared file.
   - **API** — per endpoint: method + path, auth, request (params/query/body
     with types and limits), response shape, statuses, error `{code,message}`
     with stable codes. Define null vs omitted vs empty collection, ordering
     with a unique tie-breaker, pagination bounds.
   - **WebSocket** — events and payloads, if any.
   - **Data** — migrations (additive? backfill? reversible?), indexes,
     constraints, seed changes.
   - **Client behavior** — state ownership (URL/Redux/local), stale-response
     handling, loading/empty/error states, cache invalidation.
   - **Edge cases** — races, retries, authorization, file cleanup.
   - **Verification** — focused tests per side, full checks owner per package,
     manual/visual scenarios.
3. Present the contract to the user and wait for agreement before delegating
   implementation. Record later agreed changes in a "Refinements" section
   instead of silently rewriting earlier sections.
