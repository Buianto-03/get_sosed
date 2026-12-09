---
name: journal
description: Write or update the task journal docs/<topic>-progress.md with a resumable handoff (branch, commit, done, in progress, checks, remaining). Use when pausing or finishing a multi-step task, or to resume interrupted work from the journal.
---

# Task journal

The topic is the skill argument; if missing, reuse the journal already in use
for this task (most recently modified `docs/*-progress.md` that matches) or ask.

## Resume mode (`/journal resume <topic>`)

Read the journal, then verify it against reality: `git log --oneline -5`,
`git status --short`, and whether the files it lists exist. Report the gap
between the journal and the checkout, and propose the next step from
"Remaining". Do not rerun checks the journal records as passed unless the
related code changed since.

## Write mode (default)

Update the journal in place (append a dated section for a new session; do not
rewrite history). Keep it terse, like `docs/mvp-progress.md`:

```md
## <YYYY-MM-DD> — <short phase name>

Branch: `<branch>` at `<short sha>`; uncommitted: <yes/no, which paths>.

### Done
- <behavior delivered, not a file list>

### In progress
- <what is half-done, where, and what state it is in>

### Checks
- client: <check> — <result, counts>; server: …
- Not run: <check and why>

### Remaining
- [ ] <acceptance criterion still open>

### Decisions
- <decision> — <why>, owner
```

Fill branch and sha from git, not memory. List agents/models used when work
was delegated. Report the journal path when done.
