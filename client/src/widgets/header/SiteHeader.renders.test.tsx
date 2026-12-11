import React from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { UserRole } from '@entities/session/model/authModel';
import authReducer, { setSession } from '@entities/session/model/authSlice';
import { SiteHeader } from './SiteHeader';

const menu = vi.hoisted(() => ({ renders: 0 }));

// A plain stub renders whenever a profile menu does.
vi.mock('@shared/ui/overlay/Menu', () => ({
  Menu: () => {
    menu.renders += 1;
    return null;
  },
}));

it('keeps the profile menus when the mobile menu opens', () => {
  const store = configureStore({ reducer: { auth: authReducer } });
  store.dispatch(
    setSession({
      accessToken: 'token',
      user: {
        id: 3,
        name: 'Александр',
        email: 'user@example.com',
        roleId: 2,
        role: UserRole.User,
        emailVerifiedAt: '2026-01-01T00:00:00.000Z',
      },
    }),
  );
  const signOut = vi.fn();
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/']}>
        <SiteHeader onSignOut={signOut} />
      </MemoryRouter>
    </Provider>,
  );
  menu.renders = 0;

  fireEvent.click(screen.getByRole('button', { name: 'Меню' }));

  expect(screen.getByRole('navigation', { name: 'Мобильное меню' })).toBeInTheDocument();
  expect(menu.renders).toBe(0);
});
