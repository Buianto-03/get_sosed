import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import axiosInstance from '@shared/api/client';
import ForgotPasswordRoute from './ForgotPasswordRoute';

function open(): void {
  render(
    <MemoryRouter>
      <ForgotPasswordRoute />
    </MemoryRouter>,
  );
}
function submit(email: string): void {
  fireEvent.change(screen.getByRole('textbox', { name: /Email/ }), { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: 'Отправить ссылку' }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('validates the email before sending', () => {
  const post = vi.spyOn(axiosInstance, 'post');
  open();
  submit('not-an-email');
  expect(screen.getByText('Введите корректный email.')).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});

it('disables the form while pending and shows the neutral success text', async () => {
  let resolve!: (value: unknown) => void;
  const post = vi.spyOn(axiosInstance, 'post').mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  open();
  submit('anna@example.com');
  expect(screen.getByRole('textbox', { name: /Email/ })).toBeDisabled();
  fireEvent.submit(screen.getByRole('textbox', { name: /Email/ }).closest('form') as HTMLFormElement);
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/auth/password/forgot', { email: 'anna@example.com' });
  resolve({ status: 202, data: {} });
  expect(await screen.findByText(/Если аккаунт с таким адресом есть/)).toBeInTheDocument();
});

it('shows the rate limit message on 429', async () => {
  vi.spyOn(axiosInstance, 'post').mockRejectedValue({
    isAxiosError: true,
    response: { status: 429, data: { code: 'TOO_MANY_REQUESTS' }, headers: { 'retry-after': '60' } },
  });
  open();
  submit('anna@example.com');
  expect(await screen.findByRole('alert')).toHaveTextContent('Слишком много запросов');
});
