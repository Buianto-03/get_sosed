import React from 'react';
import { render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorPage } from './ErrorPage';
import { CHUNK_RELOAD_COOLDOWN_MS } from './helper';

function renderThrowing(error: Error): void {
  const Thrower = (): JSX.Element => {
    throw error;
  };
  const router = createMemoryRouter([
    { path: '/', element: <Thrower />, errorElement: <ErrorPage /> },
  ]);
  render(<RouterProvider router={router} />);
}

describe('ErrorPage', () => {
  const reload = vi.fn();

  beforeEach(() => {
    reload.mockClear();
    window.sessionStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('location', { ...window.location, reload });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders the error screen for a throwing route without reloading', () => {
    renderThrowing(new Error('boom'));

    expect(screen.getByRole('heading', { name: 'Что-то пошло не так' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Обновить страницу' })).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads once for a chunk load error and not a second time', () => {
    const chunkError = new Error('Failed to fetch dynamically imported module: /assets/a.js');
    renderThrowing(chunkError);
    expect(reload).toHaveBeenCalledTimes(1);

    renderThrowing(chunkError);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button', { name: 'Обновить страницу' }).length).toBeGreaterThan(0);
  });

  it('allows another reload once the cooldown has passed', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const chunkError = new Error('Failed to fetch dynamically imported module: /assets/a.js');
    renderThrowing(chunkError);
    expect(reload).toHaveBeenCalledTimes(1);

    now.mockReturnValue(1_000_000 + CHUNK_RELOAD_COOLDOWN_MS - 1);
    renderThrowing(chunkError);
    expect(reload).toHaveBeenCalledTimes(1);

    now.mockReturnValue(1_000_000 + CHUNK_RELOAD_COOLDOWN_MS);
    renderThrowing(chunkError);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('treats an unparsable stored attempt as no attempt', () => {
    window.sessionStorage.setItem('chunk-reload-attempted', 'garbage');
    renderThrowing(new Error('ChunkLoadError: Loading chunk 3 failed'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not loop when sessionStorage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    renderThrowing(new Error('ChunkLoadError: Loading chunk 3 failed'));
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads on button click', () => {
    renderThrowing(new Error('boom'));
    screen.getByRole('button', { name: 'Обновить страницу' }).click();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
