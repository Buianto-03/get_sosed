---
name: verify
description: Run the full required checks for the packages changed on this branch (client and/or server) and report a concise pass/fail summary. Use before committing, opening a PR, or declaring a task done.
---

# Verify changed packages

1. Determine affected packages from `git status --short` and
   `git diff --name-only $(git merge-base HEAD dev)...HEAD`. A package is
   affected if any file under `client/` or `server/` changed. If the user named
   a package (`/verify client`, `/verify server`), check only that one.
2. Run the checks per affected package, in this order, stopping a package at
   its first failure:
   - **client**: `cd client && npm test`, `npm run lint` (includes FSD
     boundaries), `npm run build`. If routes, lazy imports or dependencies
     changed, also `npm run check:bundle` after the build.
   - **server**: `cd server && npm run typecheck`, `npm run lint`, `npm test`
     (builds first).
     If routes, validation, statuses or response shapes changed, confirm
     `server/docs/openapi.yaml` was updated in the same diff.
   Client and server checks are independent: run them in parallel (two Bash
   calls in one message) when both are affected. Run anything slow in the
   background and wait for it rather than polling.
3. Never run `npm run db` as part of verification.
4. Report a short table: package, check, result (with test counts when
   available). For a failure, quote only the relevant error lines with
   `file:line`, and say whether it is caused by this branch's changes or
   pre-existing (judge by whether the failing file or its dependencies are in
   the diff; never stash or reset the user's changes to find out).
