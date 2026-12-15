import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import SignInRoute from '@pages/sign-in/ui/sign-in-route/SignInRoute';
import SignUpRoute from '@pages/sign-up/ui/sign-up-route/SignUpRoute';
import axiosInstance from '@shared/api/client';
import { clearAuth } from '@entities/session/model/authSlice';
import { store } from '../store/store';

function Location(): JSX.Element {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}
function open(path: string): void {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Location />
        <Routes>
          <Route path="/sign-in" element={<SignInRoute />} />
          <Route path="/sign-up" element={<SignUpRoute />} />
          <Route path="*" element={<div>Назначение</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}
function fillSignUp(): void {
  fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'anna@example.com' } });
  fireEvent.change(screen.getByLabelText(/^Пароль/), { target: { value: 'password1' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Имя' }), { target: { value: 'Анна' } });
  fireEvent.change(screen.getByLabelText(/^Повторите пароль/), { target: { value: 'password1' } });
}
const termsBox = (): HTMLElement =>
  screen.getByRole('checkbox', { name: /Принимаю пользовательское соглашение/ });
const consentBox = (): HTMLElement =>
  screen.getByRole('checkbox', { name: /Даю согласие на обработку/ });

beforeEach(() => {
  store.dispatch(clearAuth());
});
afterEach(() => {
  cleanup();
  store.dispatch(clearAuth());
  vi.restoreAllMocks();
});

it('requires both agreements, links to the legal pages and does not send without them', () => {
  const post = vi.spyOn(axiosInstance, 'post');
  open('/sign-up');
  fillSignUp();
  fireEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));
  expect(
    screen.getByText('Примите пользовательское соглашение, чтобы зарегистрироваться.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText('Дайте согласие на обработку персональных данных, чтобы зарегистрироваться.'),
  ).toBeInTheDocument();
  expect(termsBox()).toHaveFocus();
  expect(post).not.toHaveBeenCalled();
  expect(screen.getByRole('link', { name: 'Пользовательское соглашение' })).toHaveAttribute(
    'href',
    '/terms',
  );
  expect(
    screen.getByRole('link', { name: 'Согласие на обработку персональных данных' }),
  ).toHaveAttribute('href', '/consent');
  expect(
    screen.getByRole('link', { name: 'Политика обработки персональных данных' }),
  ).toHaveAttribute('href', '/privacy');
});

it('does not send when only the terms are accepted', () => {
  const post = vi.spyOn(axiosInstance, 'post');
  open('/sign-up');
  fillSignUp();
  fireEvent.click(termsBox());
  fireEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));
  expect(consentBox()).toHaveFocus();
  expect(post).not.toHaveBeenCalled();
});

it.each([
  [{ status: 400, data: { code: 'CONSENT_REQUIRED' } }, 'принять пользовательское соглашение'],
  [{ status: 400, data: { code: 'INVALID_SIGNUP_DATA' } }, 'Проверьте имя, email и пароль'],
  [{ status: 429, data: { code: 'TOO_MANY_REQUESTS' } }, 'Слишком много попыток регистрации'],
])('maps sign-up error %j to a Russian message', async (response, text) => {
  vi.spyOn(axiosInstance, 'post').mockRejectedValue({ isAxiosError: true, response });
  open('/sign-up');
  fillSignUp();
  fireEvent.click(termsBox());
  fireEvent.click(consentBox());
  fireEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(text);
});

it('shows the rate limit message on sign-in and links to password recovery', async () => {
  vi.spyOn(axiosInstance, 'post').mockRejectedValue({
    isAxiosError: true,
    response: { status: 429, data: { code: 'TOO_MANY_REQUESTS' }, headers: {} },
  });
  open('/sign-in');
  fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'anna@example.com' } });
  fireEvent.change(screen.getByLabelText(/^Пароль/), { target: { value: 'password1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Слишком много попыток входа');
  fireEvent.click(screen.getByRole('button', { name: 'Забыли пароль?' }));
  expect(screen.getByTestId('location')).toHaveTextContent('/forgot-password');
});
