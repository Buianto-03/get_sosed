@AGENTS.md

## Claude Code Workflow

Inspect the relevant code before editing. For changes spanning several files or
both packages, present a short plan (behavior, affected packages, dependencies,
checks) first; use Plan mode when the user asks for a plan before implementation.

Work as a single agent by default. A short local change is implemented and
verified directly in the main session.

### Client/server contract changes

The main session acts as the architect and owns the contract:

1. Write or update the contract (endpoints, request/response DTOs, error codes,
   null/omitted conventions, owned paths) in `docs/<topic>-contract.md`, following
   `docs/mvp-contract.md`. Get user agreement before implementation.
2. Delegate bounded, independently checkable assignments to the `backend` and
   `frontend` subagents. Each brief states the behavior, owned paths, the agreed
   contract, constraints, success criteria, and focused checks. Keep tightly
   coupled invariants (for example a reconnect cursor and its retry transitions)
   with one owner.
3. Run independent assignments in parallel (several Agent calls in one message);
   sequence edits that depend on each other or touch the same files. Use
   `isolation: "worktree"` when parallel writers might overlap.
4. After implementation stabilizes, run the `reviewer` subagent on the combined
   diff against the contract and ARCH.md, and send fixes back to the owner.
5. Assign one owner per package for the full checks listed in AGENTS.md. Reuse
   passing results for unchanged code; rerun after changes that affect them.

Subagents cannot spawn further subagents, so delegation always happens from the
main session. Use `visual-qa` for responsive layout, focus, scrolling, and
screenshot checks in the built-in browser.

### Model choice

| Assignment | Agent / model |
| --- | --- |
| Bounded client or server implementation | `frontend` / `backend` (Sonnet) |
| Visual and browser verification | `visual-qa` (Sonnet) |
| Implementation needing extra engineering decisions (races, coupled modules) | `frontend` / `backend` with `model: opus` |
| Integration and contract review | `reviewer` (Opus) |

After a failed implementation attempt, diagnose the failure and clarify the
brief before retrying; escalate to Opus when the task needs an additional
engineering decision. Report any escalation and the models used.

### Interrupted work

Keep a task journal in `docs/<topic>-progress.md` (see `docs/mvp-progress.md`)
for multi-session work: branch and commit, changes in progress, completed
checks, and remaining criteria. Resume from it (`/journal resume <topic>`).
`docs/archive/` holds closed plans and journals; read them only when the task
needs that history.

### Project skills and hooks

- `/verify` — full checks for changed packages; `/contract <topic>` — draft a
  client/server contract; `/journal <topic>` — write or resume a handoff.
- A Stop hook runs ESLint on uncommitted `client/src` TS/TSX files and the FSD
  boundary check before each turn ends; problems block finishing until fixed.

### Safety

- `npm run db` in `server/` drops the development database. Run it only when the
  user asks.
- Never read or print `.env` files; use `server/.env.exmaple` as the reference.
