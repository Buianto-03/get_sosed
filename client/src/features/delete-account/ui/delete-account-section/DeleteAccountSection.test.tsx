import React from 'react';
import { configureStore, type EnhancedStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import axiosInstance from '@shared/api/client';
import authReducer, { setSession } from '@entities/session/model/authSlice';
import type { AuthState } from '@entities/session/model/authModel';
import { UserRole, UserStatus } from '@entities/session/model/authModel';
import { DeleteAccountSection } from './DeleteAccountSection';

type TestStore = EnhancedStore<{ auth: AuthState }>;

const originalAdapter = axiosInstance.defaults.adapter;
const user = {
  id: 1,
  name: 'Анна',
  email: 'a@b.c',
  roleId: 2,
  role: UserRole.User,
  emailVerifiedAt: null,
};

function setup(): TestStore {
  const store = configureStore({ reducer: { auth: authReducer } });
  store.dispatch(setSession({ accessToken: 'token', user }));
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/profile/edit']}>
        <Routes>
          <Route path="/" element={<p>Главная</p>} />
          <Route path="/profile/edit" element={<DeleteAccountSection />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
  return store;
}

function open(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Удалить аккаунт' }));
}

function confirm(password: string): void {
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Удалить навсегда' }));
}

function failWith(
  status: number,
  data: unknown,
  headers = {},
): Mock<[InternalAxiosRequestConfig], Promise<never>> {
  const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
    throw new AxiosError('Rejected', 'ERR_BAD_REQUEST', config, undefined, {
      data,
      status,
      statusText: 'Rejected',
      headers,
      config,
    });
  });
  axiosInstance.defaults.adapter = adapter;
  return adapter;
}

afterEach(() => {
  axiosInstance.defaults.adapter = originalAdapter;
});

describe('DeleteAccountSection', () => {
  it('clears the session and goes home on success without calling logout', async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => ({
      data: '',
      status: 204,
      statusText: 'No Content',
      headers: {},
      config,
    }));
    axiosInstance.defaults.adapter = adapter;
    const store = setup();

    open();
    expect(screen.getByText(/безвозвратно/)).toBeInTheDocument();
    expect(screen.getByLabelText('Пароль')).toHaveFocus();
    confirm('secret-123');

    expect(await screen.findByText('Главная')).toBeInTheDocument();
    expect(store.getState().auth.user.status).toBe(UserStatus.Guest);
    expect(store.getState().auth.accessToken).toBe('');
    expect(adapter).toHaveBeenCalledTimes(1);
    const request = adapter.mock.calls[0][0];
    expect(request.method).toBe('delete');
    expect(request.url).toBe('/users/me');
    expect(JSON.parse(request.data as string)).toEqual({ password: 'secret-123' });
  });

  it('keeps the password field focusable and read-only while deleting', async () => {
    let fail: () => void = () => undefined;
    axiosInstance.defaults.adapter = vi.fn(
      (config: InternalAxiosRequestConfig) =>
        new Promise((_resolve, reject) => {
          fail = () =>
            reject(
              new AxiosError('Rejected', 'ERR_BAD_REQUEST', config, undefined, {
                data: { code: 'WRONG_PASSWORD' },
                status: 403,
                statusText: 'Rejected',
                headers: {},
                config,
              }),
            );
        }),
    ) as never;
    setup();

    open();
    const field = screen.getByLabelText('Пароль');
    field.focus();
    confirm('secret-123');
    await waitFor(() => expect(field).toHaveAttribute('readonly'));
    expect(field).toBeEnabled();
    expect(field).toHaveFocus();
    fail();
    expect(await screen.findByText('Неверный пароль')).toBeInTheDocument();
    expect(field).not.toHaveAttribute('readonly');
  });

  it('keeps the dialog open on WRONG_PASSWORD and does not refresh', async () => {
    const adapter = failWith(403, { code: 'WRONG_PASSWORD' });
    const store = setup();

    open();
    confirm('bad');

    expect(await screen.findByText('Неверный пароль')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Пароль')).toHaveFocus();
    expect(store.getState().auth.user.status).toBe(UserStatus.Logged);
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it('shows wait time on 429 and a generic message on failures', async () => {
    failWith(429, { code: 'TOO_MANY_REQUESTS' }, { 'retry-after': '120' });
    setup();

    open();
    confirm('secret-123');
    expect(await screen.findByText(/через 2 мин/)).toBeInTheDocument();

    failWith(500, { code: 'ACCOUNT_DELETE_FAILED' });
    fireEvent.click(screen.getByRole('button', { name: 'Удалить навсегда' }));
    expect(
      await screen.findByText('Не удалось удалить аккаунт. Попробуйте ещё раз.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('requires a password and resets the field on cancel', () => {
    const adapter = vi.fn();
    axiosInstance.defaults.adapter = adapter;
    setup();

    open();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить навсегда' }));
    expect(screen.getByText('Введите пароль для подтверждения.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'typed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    open();
    expect(screen.getByLabelText('Пароль')).toHaveValue('');
    expect(screen.queryByText('Введите пароль для подтверждения.')).not.toBeInTheDocument();
    expect(adapter).not.toHaveBeenCalled();
  });
});
