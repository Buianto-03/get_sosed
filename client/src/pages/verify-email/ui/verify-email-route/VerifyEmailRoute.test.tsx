import React, { StrictMode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import axiosInstance from '@shared/api/client';
import { checkAuthThunk } from '@entities/session/model/authThunk';
import { UserRole, UserStatus } from '@entities/session/model/authModel';
import authReducer, { clearAuth, setSession } from '@entities/session/model/authSlice';
import VerifyEmailRoute from './VerifyEmailRoute';

const store = configureStore({ reducer: { auth: authReducer } });

const unverified = {
  id: 1,
  name: 'Анна',
  email: 'anna@example.com',
  roleId: 2,
  role: UserRole.User,
  emailVerifiedAt: null,
};

function Location(): JSX.Element {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}

function open(search = '?token=abc', target: typeof store = store): void {
  render(
    <StrictMode>
      <Provider store={target}>
        <MemoryRouter initialEntries={[`/verify-email${search}`]}>
          <Location />
          <VerifyEmailRoute />
        </MemoryRouter>
      </Provider>
    </StrictMode>,
  );
}

afterEach(() => {
  cleanup();
  store.dispatch(clearAuth());
  vi.restoreAllMocks();
});

it('posts the token exactly once under StrictMode and shows pending then success', async () => {
  let resolve!: (value: unknown) => void;
  const post = vi.spyOn(axiosInstance, 'post').mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  open();
  expect(screen.getByText('Подтверждаем адрес…')).toBeInTheDocument();
  resolve({ data: { verified: true } });
  expect(await screen.findByText('Email подтверждён. Спасибо!')).toBeInTheDocument();
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/auth/email/verify', { token: 'abc' });
});

it('refreshes the session of a logged-in user after success', async () => {
  store.dispatch(setSession({ accessToken: 't', user: unverified }));
  vi.spyOn(axiosInstance, 'post').mockResolvedValue({ data: { verified: true } });
  const get = vi.spyOn(axiosInstance, 'get').mockResolvedValue({
    data: {
      accessToken: 'fresh',
      user: { ...unverified, emailVerifiedAt: '2026-12-09T10:00:00.000Z' },
    },
  });
  open();
  await waitFor(() => expect(get).toHaveBeenCalledWith('/tokens/refresh'));
  await waitFor(() => {
    const { user } = store.getState().auth;
    expect(user.status === UserStatus.Logged && user.emailVerifiedAt).toBe(
      '2026-12-09T10:00:00.000Z',
    );
  });
});

it('shows INVALID_TOKEN and offers resend to a logged-in user', async () => {
  store.dispatch(setSession({ accessToken: 't', user: unverified }));
  const post = vi
    .spyOn(axiosInstance, 'post')
    .mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 400, data: { code: 'INVALID_TOKEN' } },
    })
    .mockResolvedValueOnce({ data: { sent: true } });
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка недействительна');
  fireEvent.click(screen.getByRole('button', { name: 'Отправить письмо ещё раз' }));
  expect(await screen.findByText(/Письмо отправлено/)).toBeInTheDocument();
  expect(post).toHaveBeenLastCalledWith('/auth/email/resend');
});

it('does not post without a token and offers sign-in to guests', () => {
  const post = vi.spyOn(axiosInstance, 'post');
  open('');
  expect(screen.getByRole('alert')).toHaveTextContent('Ссылка недействительна');
  expect(screen.getByRole('link', { name: 'Войти' })).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});

it('removes the token from the address bar but still verifies it once', async () => {
  const post = vi.spyOn(axiosInstance, 'post').mockResolvedValue({ data: { verified: true } });
  open();
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/verify-email$/));
  expect(await screen.findByText('Email подтверждён. Спасибо!')).toBeInTheDocument();
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/auth/email/verify', { token: 'abc' });
});

it('refreshes again after a cold-load auth check that raced the verification', async () => {
  const cold = configureStore({ reducer: { auth: authReducer } });
  let finishCheck!: (value: unknown) => void;
  const stale = { accessToken: 'old', user: unverified };
  const fresh = {
    accessToken: 'fresh',
    user: { ...unverified, emailVerifiedAt: '2026-12-09T10:00:00.000Z' },
  };
  const get = vi
    .spyOn(axiosInstance, 'get')
    .mockReturnValueOnce(
      new Promise((done) => {
        finishCheck = done;
      }),
    )
    .mockResolvedValue({ data: fresh });
  vi.spyOn(axiosInstance, 'post').mockResolvedValue({ data: { verified: true } });
  void cold.dispatch(checkAuthThunk());
  open('?token=abc', cold);
  expect(await screen.findByText('Email подтверждён. Спасибо!')).toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(1);
  finishCheck({ data: stale });
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await waitFor(() => {
    const { user } = cold.getState().auth;
    expect(user.status === UserStatus.Logged && user.emailVerifiedAt).toBe(
      '2026-12-09T10:00:00.000Z',
    );
  });
});

it('moves focus to the result message when the state changes', async () => {
  let resolve!: (value: unknown) => void;
  vi.spyOn(axiosInstance, 'post').mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  open();
  expect(document.body).toHaveFocus();
  resolve({ data: { verified: true } });
  const message = await screen.findByText('Email подтверждён. Спасибо!');
  await waitFor(() => expect(message.closest('[tabindex="-1"]')).toHaveFocus());
});
