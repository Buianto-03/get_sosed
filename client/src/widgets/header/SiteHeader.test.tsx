import React from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { UserRole, type BackendUserT } from '@entities/session/model/authModel';
import authReducer, { clearAuth, setSession } from '@entities/session/model/authSlice';
import { SiteHeader, type SiteHeaderProps } from './SiteHeader';

function CurrentPath(): JSX.Element {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname + location.search + location.hash}</output>;
}

const memberUser: BackendUserT = {
  id: 3,
  name: 'Александр Петров',
  email: 'user@example.com',
  roleId: 2, role: UserRole.User, emailVerifiedAt: '2026-01-01T00:00:00.000Z',
};

function renderHeader(
  props: SiteHeaderProps = {},
  initialPath = '/',
  user?: BackendUserT,
): void {
  const store = configureStore({ reducer: { auth: authReducer } });
  if (user) {
    store.dispatch(setSession({ accessToken: 'test-token', user }));
  } else {
    store.dispatch(clearAuth());
  }

  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialPath]}>
        <SiteHeader onSignOut={props.onSignOut} availableRoutes={props.availableRoutes} />
        <CurrentPath />
      </MemoryRouter>
    </Provider>,
  );
}

describe('SiteHeader', () => {
  it('does not mark search as active on the publication route', () => {
    renderHeader({}, '/listings/new', memberUser);

    const navigation = screen.getByRole('navigation', { name: 'Основная навигация' });
    expect(within(navigation).getByRole('link', { name: 'Поиск' })).not.toHaveAttribute('aria-current');
  });

  it('marks the active route and navigates from the guest header', () => {
    renderHeader({}, '/listings');

    const navigation = screen.getByRole('navigation', { name: 'Основная навигация' });
    expect(within(navigation).getByRole('link', { name: 'Поиск' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    fireEvent.click(within(navigation).getByRole('link', { name: 'Регистрация' }));
    expect(screen.getByTestId('current-path')).toHaveTextContent('/sign-up');
  });

  it('preserves a safe returnTo when switching auth pages from the header', () => {
    const returnTo = '/messages/7?listingId=4#composer';
    const search = new URLSearchParams({ returnTo }).toString();
    renderHeader({}, `/sign-in?${search}`);

    fireEvent.click(screen.getByRole('link', { name: 'Регистрация' }));

    const location = screen.getByTestId('current-path').textContent ?? '';
    expect(location.startsWith('/sign-up?')).toBe(true);
    expect(new URLSearchParams(location.split('?')[1]).get('returnTo')).toBe(returnTo);
  });

  it('opens and closes the mobile menu with Escape and outside click', () => {
    renderHeader();

    const trigger = screen.getByRole('button', { name: 'Меню' });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('navigation', { name: 'Мобильное меню' });
    expect(within(menu).getByRole('link', { name: 'Сообщения' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('navigation', { name: 'Мобильное меню' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('navigation', { name: 'Мобильное меню' })).not.toBeInTheDocument();

    fireEvent.click(trigger);
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Мобильное меню' })).getByRole('link', {
        name: 'О нас',
      }),
    );
    expect(screen.getByTestId('current-path')).toHaveTextContent('/about');
    expect(screen.queryByRole('navigation', { name: 'Мобильное меню' })).not.toBeInTheDocument();
  });

  it('shows the member actions and profile menu', () => {
    const onSignOut = vi.fn();
    renderHeader({ onSignOut }, '/profile', memberUser);

    const navigation = screen.getByRole('navigation', { name: 'Основная навигация' });
    expect(within(navigation).queryByRole('link', { name: 'Войти' })).not.toBeInTheDocument();
    fireEvent.click(within(navigation).getByRole('link', { name: 'Разместить объявление' }));
    expect(screen.getByTestId('current-path')).toHaveTextContent('/listings/new');

    fireEvent.click(within(navigation).getByRole('button', { name: 'Меню профиля: Александр Петров' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Выйти' }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it('hides navigation items while their destinations have not been registered', () => {
    renderHeader({ availableRoutes: ['home', 'search', 'signin', 'signup'] });

    const navigation = screen.getByRole('navigation', { name: 'Основная навигация' });
    expect(within(navigation).getByRole('link', { name: 'Поиск' })).toBeInTheDocument();
    expect(within(navigation).queryByRole('link', { name: 'О нас' })).not.toBeInTheDocument();
    expect(within(navigation).queryByRole('link', { name: 'Регистрация' })).toBeInTheDocument();
  });
});
