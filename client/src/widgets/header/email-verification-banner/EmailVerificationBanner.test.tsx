import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, expect, it, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import axiosInstance from '@shared/api/client';
import { UserRole } from '@entities/session/model/authModel';
import authReducer, { clearAuth, setSession } from '@entities/session/model/authSlice';
import { EmailVerificationBanner } from './EmailVerificationBanner';

const store = configureStore({ reducer: { auth: authReducer } });

const user = {
  id: 1,
  name: 'Анна',
  email: 'anna@example.com',
  roleId: 2,
  role: UserRole.User,
  emailVerifiedAt: null as string | null,
};

function open(emailVerifiedAt: string | null | undefined): void {
  if (emailVerifiedAt === undefined) {
    store.dispatch(clearAuth());
  } else {
    store.dispatch(setSession({ accessToken: 't', user: { ...user, emailVerifiedAt } }));
  }
  render(
    <Provider store={store}>
      <EmailVerificationBanner />
    </Provider>,
  );
}
const resendButton = (): HTMLElement =>
  screen.getByRole('button', { name: 'Отправить письмо ещё раз' });

afterEach(() => {
  cleanup();
  store.dispatch(clearAuth());
  window.localStorage.clear();
  vi.restoreAllMocks();
});

function renderPending(): ReturnType<typeof configureStore> {
  const pendingStore = configureStore({ reducer: { auth: authReducer } });
  render(
    <Provider store={pendingStore}>
      <EmailVerificationBanner />
    </Provider>,
  );
  return pendingStore;
}

it('reserves its place while the session of an unverified user is restored', () => {
  open(null);
  cleanup();
  const pendingStore = renderPending();
  expect(screen.getByText(/Подтвердите email/)).toBeInTheDocument();
  expect(resendButton()).toBeDisabled();
  act(() => {
    pendingStore.dispatch(setSession({ accessToken: 't', user }));
  });
  expect(resendButton()).toBeEnabled();
});

it('shows nothing while restoring without the hint and forgets it once verified', () => {
  renderPending();
  expect(screen.queryByText(/Подтвердите email/)).toBeNull();
  cleanup();
  open(null);
  cleanup();
  open('2026-01-01T00:00:00.000Z');
  cleanup();
  renderPending();
  expect(screen.queryByText(/Подтвердите email/)).toBeNull();
});

it('is hidden for guests and verified users', () => {
  open(undefined);
  expect(screen.queryByText(/Подтвердите email/)).toBeNull();
  cleanup();
  open('2026-01-01T00:00:00.000Z');
  expect(screen.queryByText(/Подтвердите email/)).toBeNull();
});

it('resends once and confirms in a live region', async () => {
  let resolve!: (value: unknown) => void;
  const post = vi.spyOn(axiosInstance, 'post').mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  open(null);
  expect(screen.getByText(/Подтвердите email/)).toBeInTheDocument();
  fireEvent.click(resendButton());
  fireEvent.click(resendButton());
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/auth/email/resend');
  resolve({ status: 202, data: { sent: true } });
  expect(await screen.findByText(/Письмо отправлено/)).toBeInTheDocument();
  expect(resendButton()).toBeDisabled();
});

it('shows rate limit and already-verified results', async () => {
  const post = vi
    .spyOn(axiosInstance, 'post')
    .mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 429, data: { code: 'TOO_MANY_REQUESTS' }, headers: {} },
    })
    .mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 409, data: { code: 'EMAIL_ALREADY_VERIFIED' } },
    });
  vi.spyOn(axiosInstance, 'get').mockResolvedValue({
    data: { accessToken: 'x', user: { ...user, emailVerifiedAt: '2026-12-09T10:00:00.000Z' } },
  });
  open(null);
  fireEvent.click(resendButton());
  expect(await screen.findByText(/Слишком часто/)).toBeInTheDocument();
  fireEvent.click(resendButton());
  // The refreshed session carries emailVerifiedAt, so the banner disappears.
  await waitFor(() => expect(screen.queryByText(/Подтвердите email/)).toBeNull());
  expect(post).toHaveBeenCalledTimes(2);
});
