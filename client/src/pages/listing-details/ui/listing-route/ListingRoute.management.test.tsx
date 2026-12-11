import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listingService } from '@entities/listing/api/listingService';
import {
  likedListingsReducer,
  listingReducer,
  ListingStatus,
  type Listing,
} from '@entities/listing/model';
import likeService from '@entities/like/api/likeService';
import likesReducer from '@entities/like/model/likesSlice';
import authReducer, { clearAuth, setSession } from '@entities/session/model/authSlice';
import { UserRole } from '@entities/session/model/authModel';
import type * as EnvModule from '@shared/config/env';
import { emailNotVerifiedMessages } from '@shared/config/messages';
import ListingRoute from './ListingRoute';

const env = vi.hoisted(() => ({ supportEmail: 'support@example.com' as string | undefined }));
vi.mock('@shared/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof EnvModule>();
  return {
    ...actual,
    get SUPPORT_EMAIL() {
      return env.supportEmail;
    },
  };
});

const OWNER_ID = 2;
const listing: Listing = {
  id: 7,
  title: 'Комната у парка',
  price: 20000,
  userId: OWNER_ID,
  body: null,
  floor: null,
  rooms: null,
  square: null,
  createdAt: '',
  updatedAt: '',
  status: ListingStatus.Active,
  user: { id: OWNER_ID, name: 'Анна' },
  location: null,
};

enum Viewer {
  Guest = 'guest',
  Owner = 'owner',
  Admin = 'admin',
  Other = 'other',
  Pending = 'pending',
}

function renderRoute(viewer: Viewer, shown: Listing = listing): ReturnType<typeof configureStore> {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      likedListings: likedListingsReducer,
      listing: listingReducer,
      likes: likesReducer,
    },
  });
  if (viewer === Viewer.Guest) {
    store.dispatch(clearAuth());
  } else if (viewer === Viewer.Pending) {
    // The initial auth state is pending until the session is restored.
  } else {
    store.dispatch(
      setSession({
        accessToken: 'token',
        user: {
          id: viewer === Viewer.Owner ? OWNER_ID : 9,
          name: 'User',
          email: 'a@b.c',
          roleId: viewer === Viewer.Admin ? 1 : 2,
          role: viewer === Viewer.Admin ? UserRole.Admin : UserRole.User,
          emailVerifiedAt: '2026-01-01T00:00:00.000Z',
        },
      }),
    );
  }
  vi.spyOn(listingService, 'getListingById').mockResolvedValue(shown);
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/listings/7']}>
        <Routes>
          <Route path="/listings/:listingId" element={<ListingRoute />} />
          <Route path="/profile" element={<h1>Профиль</h1>} />
          <Route path="/listings" element={<h1>Каталог</h1>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
  return store;
}

beforeEach(() => {
  env.supportEmail = 'support@example.com';
  vi.spyOn(likeService, 'getLikesByListingId').mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('listing details actions', () => {
  it('shows edit, archive and delete actions to the owner', async () => {
    renderRoute(Viewer.Owner);
    const actions = await screen.findByRole('group', { name: /Управление объявлением/ });
    expect(within(actions).getByRole('button', { name: 'Редактировать' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Снять с публикации' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Удалить' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Пожаловаться' })).not.toBeInTheDocument();
  });

  it('offers restore to the owner of an archived listing', async () => {
    renderRoute(Viewer.Owner, { ...listing, status: ListingStatus.Archived });
    const actions = await screen.findByRole('group', { name: /Управление объявлением/ });
    expect(within(actions).getByRole('button', { name: 'Вернуть в публикацию' })).toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Снять с публикации' })).toBeNull();
  });

  it('shows only archive and delete to an admin who is not the owner', async () => {
    renderRoute(Viewer.Admin);
    const actions = await screen.findByRole('group', { name: /Управление объявлением/ });
    expect(within(actions).getByRole('button', { name: 'Снять с публикации' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Удалить' })).toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Редактировать' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Пожаловаться' })).not.toBeInTheDocument();
  });

  it('does not offer restore to an admin for an archived listing', async () => {
    renderRoute(Viewer.Admin, { ...listing, status: ListingStatus.Archived });
    const actions = await screen.findByRole('group', { name: /Управление объявлением/ });
    expect(within(actions).queryByRole('button', { name: 'Снять с публикации' })).toBeNull();
    expect(within(actions).queryByRole('button', { name: 'Вернуть в публикацию' })).toBeNull();
    expect(within(actions).getByRole('button', { name: 'Удалить' })).toBeInTheDocument();
  });

  it.each([Viewer.Guest, Viewer.Other])('shows only the complaint link to a %s', async (viewer) => {
    renderRoute(viewer);
    const complaint = await screen.findByRole('link', { name: 'Пожаловаться' });
    expect(complaint).toHaveAttribute(
      'href',
      `mailto:support@example.com?subject=${encodeURIComponent('Жалоба на объявление #7')}`,
    );
    expect(screen.queryByRole('group', { name: /Управление объявлением/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Удалить' })).toBeNull();
  });

  it('shows neither actions nor the complaint link while the session is pending', async () => {
    renderRoute(Viewer.Pending);
    await screen.findByRole('heading', { name: 'Комната у парка' });
    expect(screen.queryByRole('link', { name: 'Пожаловаться' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Управление объявлением/ })).toBeNull();
  });

  it('hides the complaint link when the support address is not configured', async () => {
    env.supportEmail = undefined;
    renderRoute(Viewer.Other);
    await screen.findByRole('heading', { name: 'Комната у парка' });
    expect(screen.queryByRole('link', { name: 'Пожаловаться' })).not.toBeInTheDocument();
  });

  it('marks an archived listing and hides the author contacts', async () => {
    renderRoute(Viewer.Other, { ...listing, status: ListingStatus.Archived });
    await screen.findByRole('heading', { name: 'Комната у парка' });
    expect(screen.getByText('Снято с публикации')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Написать автору' })).not.toBeInTheDocument();
    expect(screen.queryByText('Анна')).not.toBeInTheDocument();
    expect(screen.getByText(/контакты автора скрыты/)).toBeInTheDocument();
  });

  it('shows contacts of an active listing', async () => {
    renderRoute(Viewer.Other);
    expect(await screen.findByRole('button', { name: 'Написать автору' })).toBeEnabled();
    expect(screen.queryByText('Снято с публикации')).not.toBeInTheDocument();
  });

  it('archives the listing and shows the badge after the server confirms', async () => {
    const update = vi
      .spyOn(listingService, 'updateListingStatus')
      .mockResolvedValue({ id: 7, status: ListingStatus.Archived });
    renderRoute(Viewer.Owner);
    const archive = await screen.findByRole('button', { name: 'Снять с публикации' });
    fireEvent.click(archive);
    fireEvent.click(archive);
    expect(update).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledWith(7, ListingStatus.Archived);
    expect(await screen.findByText('Снято с публикации')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Вернуть в публикацию' })).toBeEnabled();
  });

  it('shows the email verification message when restore is rejected', async () => {
    vi.spyOn(listingService, 'updateListingStatus').mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: { code: 'EMAIL_NOT_VERIFIED' } },
    });
    renderRoute(Viewer.Owner, { ...listing, status: ListingStatus.Archived });
    fireEvent.click(await screen.findByRole('button', { name: 'Вернуть в публикацию' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(emailNotVerifiedMessages.publish);
  });

  it('cancels deletion without a request', async () => {
    const remove = vi.spyOn(listingService, 'deleteListing').mockResolvedValue(undefined);
    renderRoute(Viewer.Owner);
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить' }));
    const dialog = screen.getByRole('dialog', { name: 'Удалить объявление?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Комната у парка' })).toBeInTheDocument();
  });

  it('deletes after confirmation and opens the profile for the owner', async () => {
    const remove = vi.spyOn(listingService, 'deleteListing').mockResolvedValue(undefined);
    renderRoute(Viewer.Owner);
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить' }));
    const confirm = within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Удалить объявление',
    });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(await screen.findByRole('heading', { name: 'Профиль' })).toBeInTheDocument();
    expect(screen.queryByText('Объявление не найдено')).not.toBeInTheDocument();
    expect(remove).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledWith(7);
  });

  it('leaves for the profile when the listing was already deleted on archive', async () => {
    vi.spyOn(listingService, 'updateListingStatus').mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, data: { code: 'LISTING_NOT_FOUND' } },
    });
    renderRoute(Viewer.Owner);
    fireEvent.click(await screen.findByRole('button', { name: 'Снять с публикации' }));
    expect(await screen.findByRole('heading', { name: 'Профиль' })).toBeInTheDocument();
    expect(screen.queryByText('Объявление не найдено')).not.toBeInTheDocument();
  });

  it('deletes after confirmation and opens the catalog for an admin', async () => {
    vi.spyOn(listingService, 'deleteListing').mockResolvedValue(undefined);
    renderRoute(Viewer.Admin);
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить объявление' }),
    );
    expect(await screen.findByRole('heading', { name: 'Каталог' })).toBeInTheDocument();
  });

  it('keeps the dialog open with a readable error when deletion is forbidden', async () => {
    vi.spyOn(listingService, 'deleteListing').mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: { code: 'FORBIDDEN' } },
    });
    renderRoute(Viewer.Admin);
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить объявление' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Недостаточно прав для этого действия.',
    );
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Удалить объявление' })).toBeEnabled(),
    );
  });
});
