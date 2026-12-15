import React from 'react';
import { configureStore, type EnhancedStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import axiosInstance from '@shared/api/client';
import authReducer, { setSession } from '@entities/session/model/authSlice';
import type { AuthState } from '@entities/session/model/authModel';
import { UserRole, UserStatus } from '@entities/session/model/authModel';
import { ChangePasswordForm } from './ChangePasswordForm';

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
  store.dispatch(setSession({ accessToken: 'old-token', user }));
  render(
    <Provider store={store}>
      <ChangePasswordForm />
    </Provider>,
  );
  return store;
}

function fill(current: string, next: string, repeat: string): void {
  fireEvent.change(screen.getByLabelText('Текущий пароль'), { target: { value: current } });
  fireEvent.change(screen.getByLabelText('Новый пароль'), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('Повторите новый пароль'), { target: { value: repeat } });
}

function submit(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Изменить пароль' }));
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

describe('ChangePasswordForm', () => {
  it('validates fields on the client before sending', () => {
    const adapter = vi.fn();
    axiosInstance.defaults.adapter = adapter;
    setup();

    submit();
    expect(screen.getByText('Введите текущий пароль.')).toBeInTheDocument();

    fill('old-pass', 'short1', 'short2');
    submit();
    expect(screen.getByText(/от 9 до 72 символов и хотя бы одну цифру/)).toBeInTheDocument();
    expect(screen.getByText('Пароли не совпадают.')).toBeInTheDocument();

    fill('old-pass', 'nodigitshere', 'nodigitshere');
    submit();
    expect(screen.getByText(/от 9 до 72 символов и хотя бы одну цифру/)).toBeInTheDocument();
    expect(adapter).not.toHaveBeenCalled();
  });

  it('stores the new session and clears the form on success', async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => ({
      data: { accessToken: 'new-token', user: { ...user, name: 'Анна Новая' } },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }));
    axiosInstance.defaults.adapter = adapter;
    const store = setup();

    fill('old-pass', 'newpass123', 'newpass123');
    submit();

    expect(await screen.findByText('Пароль изменён.')).toBeInTheDocument();
    expect(store.getState().auth.accessToken).toBe('new-token');
    expect(store.getState().auth.user).toMatchObject({
      status: UserStatus.Logged,
      name: 'Анна Новая',
    });
    expect(screen.getByLabelText('Текущий пароль')).toHaveValue('');
    expect(screen.getByLabelText('Новый пароль')).toHaveValue('');
    expect(screen.getByLabelText('Повторите новый пароль')).toHaveValue('');
    expect(adapter.mock.calls[0][0].url).toBe('/users/me/password');
    expect(JSON.parse(adapter.mock.calls[0][0].data as string)).toEqual({
      currentPassword: 'old-pass',
      newPassword: 'newpass123',
    });
  });

  it('shows WRONG_PASSWORD on the current password field and keeps the session', async () => {
    failWith(403, { code: 'WRONG_PASSWORD' });
    const store = setup();

    fill('bad-pass', 'newpass123', 'newpass123');
    submit();

    expect(await screen.findByText('Неверный текущий пароль')).toBeInTheDocument();
    expect(screen.getByLabelText('Текущий пароль')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Текущий пароль')).toHaveFocus();
    expect(store.getState().auth.accessToken).toBe('old-token');
    expect(screen.getByLabelText('Новый пароль')).toHaveValue('newpass123');
  });

  it('shows INVALID_PASSWORD from the server on the new password field', async () => {
    failWith(400, { code: 'INVALID_PASSWORD' });
    setup();

    fill('old-pass', 'newpass123', 'newpass123');
    submit();

    expect(await screen.findByText(/от 9 до 72 символов и хотя бы одну цифру/)).toBeInTheDocument();
    expect(screen.getByLabelText('Новый пароль')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Новый пароль')).toHaveFocus();
  });

  it('shows the wait time for 429 and a generic message otherwise', async () => {
    failWith(429, { code: 'TOO_MANY_REQUESTS' }, { 'retry-after': '600' });
    setup();

    fill('old-pass', 'newpass123', 'newpass123');
    submit();
    expect(await screen.findByText(/через 10 мин/)).toBeInTheDocument();

    failWith(500, { code: 'PASSWORD_CHANGE_FAILED' });
    submit();
    expect(
      await screen.findByText('Не удалось изменить пароль. Попробуйте ещё раз.'),
    ).toBeInTheDocument();
  });

  it('ignores a second submit while the request is pending', async () => {
    let finish: () => void = () => undefined;
    const adapter = vi.fn(
      (config: InternalAxiosRequestConfig) =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              data: { accessToken: 't', user },
              status: 200,
              statusText: 'OK',
              headers: {},
              config,
            });
        }),
    );
    axiosInstance.defaults.adapter = adapter as never;
    setup();

    fill('old-pass', 'newpass123', 'newpass123');
    screen.getByLabelText('Новый пароль').focus();
    submit();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Изменить пароль' })).toBeDisabled(),
    );
    // readOnly (not disabled) keeps the fields focusable while the request runs.
    ['Текущий пароль', 'Новый пароль', 'Повторите новый пароль'].forEach((label) => {
      const field = screen.getByLabelText(label);
      expect(field).toHaveAttribute('readonly');
      expect(field).toBeEnabled();
    });
    expect(screen.getByLabelText('Новый пароль')).toHaveFocus();
    fireEvent.submit(
      screen.getByRole('button', { name: 'Изменить пароль' }).closest('form') as HTMLFormElement,
    );
    expect(adapter).toHaveBeenCalledTimes(1);
    finish();
    expect(await screen.findByText('Пароль изменён.')).toBeInTheDocument();
    expect(screen.getByLabelText('Текущий пароль')).not.toHaveAttribute('readonly');
  });
});
