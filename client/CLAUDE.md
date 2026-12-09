# Client notes

Full rules: `client/ARCH.md` (read the relevant section before architectural
changes), visual system: `client/DESIGN.md`. Key points:

- FSD layers import strictly downward: `app → pages → widgets → features →
  entities → shared`. Slices of the same layer (including `pages`) never import
  each other. `pages`/`widgets`/`features`/`entities` may use `@app/store/hooks`.
- Relative imports within a slice and within `app`/`shared`; layer aliases
  (`@pages`, `@entities`, …) across slices. Computed `import()` paths are not
  checked by the boundary script — review them manually.
- API layers validate responses with Zod schemas directly; photo paths are
  resolved through `shared/config/media.ts`.
- Applied filters and tag IDs live in the URL; form state holds only the draft.
  Stale feed responses must not replace newer ones.
- One WebSocket connection per authenticated session (`entities/chat/model/socket.ts`).
- Entity Redux modules: separate `{name}Slice.ts`, `{name}Thunk.ts`,
  `{name}Model.ts`, `{name}Selectors.ts` in the entity's `model/` (see AGENTS.md).
- Components: own kebab-case directory with SCSS Module, `interface` props,
  helpers in sibling `helper.ts`, tests beside the component; BEM class names.

Checks: `npm test`, `npm run lint` (includes `check:architecture`), `npm run build`;
`npm run check:bundle` after build when routes or dependencies change.
