// @vitest-environment node

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';

const checker = fileURLToPath(new URL('./check-boundaries.mjs', import.meta.url));

function check(files) {
  const project = mkdtempSync(join(tmpdir(), 'get-sosed-architecture-'));
  try {
    const paths = {
      '@app/*': ['src/app/*'],
      '@pages/*': ['src/pages/*'],
      '@widgets/*': ['src/widgets/*'],
      '@entities/*': ['src/entities/*'],
      '@domain/*': ['src/entities/*'],
      '@shared/*': ['src/shared/*'],
    };
    writeFileSync(join(project, 'tsconfig.json'), JSON.stringify({ compilerOptions: { paths } }));
    for (const [filename, content] of Object.entries(files)) {
      const path = join(project, 'src', filename);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
    const result = spawnSync(process.execPath, [checker], { cwd: project, encoding: 'utf8' });
    assert.ifError(result.error);
    return result;
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

const catalogRedux = {
  'entities/catalog/model/catalogSlice.ts': `
    import { createSlice } from '@reduxjs/toolkit';
    import './catalogThunk';
    import type { State } from './catalogModel';
    const initialState: State = { entries: [] };
    createSlice({ name: 'catalog', initialState, reducers: {} });
  `,
  'entities/catalog/model/catalogThunk.ts': `
    import { createAsyncThunk } from '@reduxjs/toolkit';
    import { selectEntries } from './catalogSelectors';
    createAsyncThunk('catalog/load', () => selectEntries({ entries: [] }));
  `,
  'entities/catalog/model/catalogModel.ts': 'export interface State { entries: string[] }',
  'entities/catalog/model/catalogSelectors.ts': `
    import type { State } from './catalogModel';
    export const selectEntries = (state: State) => state.entries;
  `,
};

test('accepts internal relatives, lower layers, lazy routes and independent Redux modules', () => {
  const { status, stdout, stderr } = check({
    ...catalogRedux,
    'app/store/hooks.ts': 'export const useAppSelector = () => null;',
    'app/router.ts': "export const load = () => import('@pages/search/page');",
    'pages/search/page.ts': `
      // import '@pages/other/page';
      const text = "export * from '@pages/other/page'";
      import './helper';
      import '@app/store/hooks';
      export { selectEntries } from '@domain/catalog/model/catalogSelectors';
    `,
    'pages/search/helper.ts': "import '@shared/assets/empty.svg?url';",
    'shared/assets/empty.svg': '<svg />',
  });
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Redux modules: OK/);
});

test('checks dynamic imports, type queries, side effects and re-exports across slices', () => {
  const { status, stderr } = check({
    'pages/search/page.ts': [
      'const load = () => import(`@pages/profile/page`);',
      "export { profile } from '../profile/page';",
    ].join('\n'),
    'pages/profile/page.ts': 'export const profile = true;',
    'entities/catalog/model/index.ts': [
      "type Page = typeof import('@pages/profile/page');",
      "import '@entities/session/model/session';",
    ].join('\n'),
    'entities/session/model/session.ts': '',
  });
  assert.equal(status, 1);
  assert.match(stderr, /pages\/search\/page\.ts:1:\d+ import .* crosses pages slices/);
  assert.match(stderr, /pages\/search\/page\.ts:2:\d+ import .* crosses pages slices/);
  assert.match(
    stderr,
    /entities\/catalog\/model\/index\.ts:1:\d+ upward import .* from entities to pages/,
  );
  assert.match(
    stderr,
    /entities\/catalog\/model\/index\.ts:2:\d+ import .* crosses entities slices/,
  );
});

test('requires relative imports within a slice and configured aliases across layers', () => {
  const { status, stderr } = check({
    'pages/search/page.ts': [
      "import '@pages/search/helper';",
      "import '../../shared/style.scss';",
    ].join('\n'),
    'pages/search/helper.ts': '',
    'shared/style.scss': '',
  });
  assert.equal(status, 1);
  assert.match(stderr, /page\.ts:1:\d+ use a relative import within pages/);
  assert.match(stderr, /page\.ts:2:\d+ use a configured alias between pages and shared/);
});

test('limits the store exception to hooks and keeps shared independent from app', () => {
  const { status, stderr } = check({
    'app/store/hooks.ts': 'export interface Root {}',
    'app/store/store.ts': '',
    'widgets/header/header.ts': [
      "import '@app/store/store';",
      "import '../../app/store/hooks';",
    ].join('\n'),
    'shared/helpers.ts': "import type { Root } from '@app/store/hooks';",
  });
  assert.equal(status, 1);
  assert.match(stderr, /header\.ts:1:\d+ upward import .* from widgets to app/);
  assert.match(stderr, /header\.ts:2:\d+ use a configured alias between widgets and app/);
  assert.match(stderr, /shared\/helpers\.ts:1:\d+ upward import .* from shared to app/);
});

test('enforces Redux factories, sibling file names and declarations', () => {
  const { status, stderr } = check({
    'entities/catalog/model/catalogSlice.ts': [
      "import { createSlice, createAsyncThunk as task } from '@reduxjs/toolkit';",
      'export interface State {}',
      'export const selectEntries = (state: State) => state;',
      "export const load = task('catalog/load', () => null);",
      "createSlice({ name: 'catalog', selectors: {} });",
    ].join('\n'),
    'entities/catalog/model/wrongModel.ts': 'export interface State {}',
    'entities/catalog/model/catalogThunks.ts': [
      "import * as toolkit from '@reduxjs/toolkit';",
      "toolkit.createAsyncThunk('catalog/loadMore', () => null);",
    ].join('\n'),
    'entities/catalog/model/catalogSelectors.ts': 'export const selectEntries = () => [];',
    'entities/catalog/ui/wrong.ts':
      "import { createSlice } from '@reduxjs/toolkit'; createSlice({});",
  });
  assert.equal(status, 1);
  assert.match(stderr, /catalogSlice\.ts:1:\d+ missing companion Redux module catalogModel\.ts/);
  assert.match(stderr, /catalogSlice\.ts:2:\d+ declare model types and enums/);
  assert.match(stderr, /catalogSlice\.ts:3:\d+ declare selectors/);
  assert.match(stderr, /catalogSlice\.ts:4:\d+ declare createAsyncThunk/);
  assert.match(stderr, /catalogSlice\.ts:5:\d+ declare slice selectors/);
  assert.match(stderr, /catalogThunks\.ts:2:\d+ declare createAsyncThunk/);
  assert.match(stderr, /catalog\/ui\/wrong\.ts:1:\d+ declare createSlice/);
});

test('rejects Model and Selectors dependencies on Slice and Thunk through a barrel', () => {
  const { status, stderr } = check({
    ...catalogRedux,
    'entities/catalog/model/index.ts': "export * from './catalogThunk';",
    'entities/catalog/model/catalogModel.ts': "export type { Root } from './catalogSlice';",
    'entities/catalog/model/catalogSelectors.ts': "export * from './index';",
  });
  assert.equal(status, 1);
  assert.match(stderr, /catalogModel\.ts:1:\d+ Model must be independent of catalogSlice\.ts/);
  assert.match(
    stderr,
    /catalogSelectors\.ts:1:\d+ Selectors must be independent of catalogThunk\.ts/,
  );
});

test('resolves Vite root imports before checking direction and alias usage', () => {
  const { status, stderr } = check({
    'shared/start.ts': "import '/src/pages/catalog/page';",
    'pages/catalog/page.ts': "import '/src/shared/logo.svg?url';",
    'shared/logo.svg': '<svg/>',
  });
  assert.equal(status, 1);
  assert.match(stderr, /upward import .* from shared to pages/);
  assert.match(stderr, /use a configured alias between pages and shared/);
});

test('checks typed Redux factory calls and permits defining a reusable factory', () => {
  const { status, stderr } = check({
    ...catalogRedux,
    'entities/catalog/model/factories.ts': [
      "import { createAsyncThunk as task } from '@reduxjs/toolkit';",
      'export const createTask = task.withTypes<{ rejectValue: string }>();',
    ].join('\n'),
    'entities/catalog/model/catalogSlice.ts': [
      "import * as rtk from '@reduxjs/toolkit';",
      "import { createTask } from './factories';",
      "rtk.createAsyncThunk.withTypes<{}>()('catalog/a', () => null);",
      "createTask('catalog/b', () => null);",
    ].join('\n'),
    'entities/catalog/model/catalogThunk.ts':
      "import { createTask } from './factories'; createTask('catalog/c', () => null);",
  });
  assert.equal(status, 1);
  assert.match(stderr, /catalogSlice\.ts:3:\d+ declare createAsyncThunk/);
  assert.match(stderr, /catalogSlice\.ts:4:\d+ declare createAsyncThunk/);
  assert.equal(stderr.trim().split('\n').length, 2);
});

test('requires interfaces for literal props and allows DTOs and composed props', () => {
  const { status, stderr } = check({
    'jsx.d.ts': 'declare namespace JSX { interface Element { render(): void } }',
    'shared/contracts.ts': 'export type Title = { title: string };',
    'shared/Card.tsx': [
      "import type { Title } from './contracts';",
      'declare const view: JSX.Element;',
      'interface CardProps { title: string }',
      'export function Card(props: CardProps) { return view; }',
      'export function Inline({ title }: { title: string }) { return view; }',
      'export const Aliased = (props: Title): JSX.Element | null => view;',
      'type Choice = { title: string } | { count: number };',
      'export function ChoiceCard(props: Choice) { return view; }',
      'export function WithId(props: Title & { id: number }) { return view; }',
      'export function getTitle(dto: Title) { return dto.title; }',
    ].join('\n'),
  });
  assert.equal(status, 1);
  assert.match(stderr, /Card\.tsx:5:\d+ declare object-shaped component props/);
  assert.match(stderr, /Card\.tsx:6:\d+ declare object-shaped component props/);
  assert.equal(stderr.trim().split('\n').length, 2);
});
