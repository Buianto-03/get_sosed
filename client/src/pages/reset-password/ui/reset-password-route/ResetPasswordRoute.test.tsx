import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import axiosInstance from '@shared/api/client';
import { UserRole, UserStatus } from '@entities/session/model/authModel';
import authReducer, { clearAuth, setSession } from '@entities/session/model/authSlice';
import ResetPasswordRoute from './ResetPasswordRoute';

function Location(): JSX.Element {
  const location = useLocation();
  return (
    <output data-testid="location">
      {location.pathname + JSON.stringify(location.state ?? null)}
    </output>
  );
}
const store = configureStore({ reducer: { auth: authReducer } });

function open(search = '?token=tok'): void {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[`/reset-password${search}`]}>
        <Location />
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordRoute />} />
          <Route path="*" element={<div>other</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}
function fill(password: string, confirm = password): void {
  fireEvent.change(screen.getByLabelText(/^Новый пароль/), { target: { value: password } });
  fireEvent.change(screen.getByLabelText(/^Повторите пароль/), { target: { value: confirm } });
  fireEvent.click(screen.getByRole('button', { name: 'Сменить пароль' }));
}

afterEach(() => {
  cleanup();
  store.dispatch(clearAuth());
  vi.restoreAllMocks();
});

it.each([
  ['short1', 'short1'],
  ['nodigitshere', 'nodigitshere'],
  [`${'a'.repeat(72)}1`, `${'a'.repeat(72)}1`],
])('rejects an invalid password client-side: %s', (password, confirm) => {
  const post = vi.spyOn(axiosInstance, 'post');
  open();
  fill(password, confirm);
  expect(screen.getByText(/от 9 до 72 символов и содержать цифру/)).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});

it('rejects a mismatched confirmation', () => {
  const post = vi.spyOn(axiosInstance, 'post');
  open();
  fill('password1', 'password2');
  expect(screen.getByText('Пароли не совпадают.')).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});

it('sends token and password, then goes to sign-in with a notice', async () => {
  let resolve!: (value: unknown) => void;
  const post = vi.spyOn(axiosInstance, 'post').mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  open();
  fill('password1');
  expect(screen.getByLabelText(/^Новый пароль/)).toBeDisabled();
  expect(post).toHaveBeenCalledWith('/auth/password/reset', {
    token: 'tok',
    password: 'password1',
  });
  resolve({ status: 204 });
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/sign-in'));
  expect(screen.getByTestId('location')).toHaveTextContent('password-reset');
});

it('links to forgot-password on INVALID_TOKEN and without a token', async () => {
  vi.spyOn(axiosInstance, 'post').mockRejectedValue({
    isAxiosError: true,
    response: { status: 400, data: { code: 'INVALID_TOKEN' } },
  });
  open();
  fill('password1');
  expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка недействительна');
  expect(screen.getByRole('link', { name: 'Запросить новую ссылку' })).toHaveAttribute(
    'href',
    '/forgot-password',
  );
  cleanup();
  open('');
  expect(screen.getByRole('link', { name: 'Запросить новую ссылку' })).toBeInTheDocument();
});

it('moves focus to the result and links back to sign-in when the token is rejected', async () => {
  vi.spyOn(axiosInstance, 'post').mockRejectedValue({
    isAxiosError: true,
    response: { status: 400, data: { code: 'INVALID_TOKEN' } },
  });
  open();
  expect(screen.getByRole('link', { name: 'Вернуться ко входу' })).toHaveAttribute(
    'href',
    '/sign-in',
  );
  fill('password1');
  const alert = await screen.findByRole('alert');
  await waitFor(() => expect(alert.parentElement).toHaveFocus());
  expect(document.body).not.toHaveFocus();
  expect(screen.getByRole('link', { name: 'Вернуться ко входу' })).toBeInTheDocument();
});

it('maps INVALID_PASSWORD and 429', async () => {
  const post = vi
    .spyOn(axiosInstance, 'post')
    .mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 400, data: { code: 'INVALID_PASSWORD' } },
    })
    .mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 429, data: { code: 'TOO_MANY_REQUESTS' }, headers: {} },
    });
  open();
  fill('password1');
  expect(await screen.findByText(/от 9 до 72 символов и содержать цифру/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Сменить пароль' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Слишком много попыток');
  expect(post).toHaveBeenCalledTimes(2);
});

it('removes the token from the address bar and still submits it', async () => {
  const post = vi.spyOn(axiosInstance, 'post').mockResolvedValue({ status: 204 });
  open();
  await waitFor(() =>
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/reset-password/),
  );
  fill('password1');
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  expect(post).toHaveBeenCalledWith('/auth/password/reset', {
    token: 'tok',
    password: 'password1',
  });
});

it('drops the revoked session of a logged-in user before going to sign-in', async () => {
  store.dispatch(
    setSession({
      accessToken: 't',
      user: {
        id: 1,
        name: 'Анна',
        email: 'anna@example.com',
        roleId: 2,
        role: UserRole.User,
        emailVerifiedAt: null,
      },
    }),
  );
  vi.spyOn(axiosInstance, 'post').mockResolvedValue({ status: 204 });
  open();
  fill('password1');
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/sign-in'));
  expect(store.getState().auth.user.status).toBe(UserStatus.Guest);
  expect(store.getState().auth.accessToken).toBe('');
});
