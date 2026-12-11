import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { listingService } from '@entities/listing/api/listingService';
import {
  likedListingsReducer,
  listingReducer,
  ListingStatus,
  type Listing,
} from '@entities/listing/model';
import likesReducer from '@entities/like/model/likesSlice';
import authReducer, { setSession } from '@entities/session/model/authSlice';
import { UserRole } from '@entities/session/model/authModel';
import ProfileRoute from './ProfileRoute';

const own = (id: number, status = ListingStatus.Active): Listing => ({
  id,
  title: `Комната ${id}`,
  body: null,
  price: 20000,
  userId: 1,
  floor: null,
  rooms: null,
  square: null,
  createdAt: '',
  updatedAt: '',
  status,
  user: { id: 1, name: 'User' },
  location: null,
});

type GetMineSpy = MockInstance<
  Parameters<typeof listingService.getMine>,
  ReturnType<typeof listingService.getMine>
>;

function renderProfile(
  items: Listing[],
  total = items.length,
): GetMineSpy {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      listing: listingReducer,
      likedListings: likedListingsReducer,
      likes: likesReducer,
    },
  });
  store.dispatch(
    setSession({
      accessToken: 'token',
      user: {
        id: 1,
        name: 'User',
        email: 'a@b.c',
        roleId: 2,
        role: UserRole.User,
        emailVerifiedAt: '2026-01-01T00:00:00.000Z',
      },
    }),
  );
  const getMine = vi.spyOn(listingService, 'getMine').mockResolvedValue({
    items,
    total,
    page: 1,
    limit: 12,
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<ProfileRoute />} />
          <Route path="/listings/:listingId/edit" element={<h1>Редактирование</h1>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
  return getMine;
}

async function myListingsRegion(): Promise<HTMLElement> {
  const region = await screen.findByRole('region', { name: 'Мои объявления' });
  await within(region).findByRole('heading', { name: 'Комната 1' });
  return region;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('own listings in the profile', () => {
  it('shows the archived badge and owner actions on own cards', async () => {
    renderProfile([own(1), own(2, ListingStatus.Archived)]);
    const mine = within(await myListingsRegion());
    const first = mine.getByRole('group', { name: 'Управление объявлением: Комната 1' });
    const second = mine.getByRole('group', { name: 'Управление объявлением: Комната 2' });
    expect(within(first).getByRole('button', { name: 'Снять с публикации' })).toBeInTheDocument();
    expect(within(second).getByRole('button', { name: 'Вернуть в публикацию' })).toBeInTheDocument();
    expect(mine.getAllByText('Снято с публикации', { selector: 'span' })).toHaveLength(1);

    fireEvent.click(within(first).getByRole('button', { name: 'Редактировать' }));
    expect(screen.getByRole('heading', { name: 'Редактирование' })).toBeInTheDocument();
  });

  it('archives and restores a listing in place', async () => {
    const update = vi
      .spyOn(listingService, 'updateListingStatus')
      .mockResolvedValueOnce({ id: 1, status: ListingStatus.Archived })
      .mockResolvedValueOnce({ id: 1, status: ListingStatus.Active });
    renderProfile([own(1)]);
    const mine = within(await myListingsRegion());
    fireEvent.click(mine.getByRole('button', { name: 'Снять с публикации' }));
    expect(await mine.findByText('Снято с публикации', { selector: 'span' })).toBeInTheDocument();
    fireEvent.click(mine.getByRole('button', { name: 'Вернуть в публикацию' }));
    expect(await mine.findByRole('button', { name: 'Снять с публикации' })).toBeEnabled();
    expect(mine.queryByText('Снято с публикации', { selector: 'span' })).not.toBeInTheDocument();
    expect(update).toHaveBeenNthCalledWith(1, 1, ListingStatus.Archived);
    expect(update).toHaveBeenNthCalledWith(2, 1, ListingStatus.Active);
  });

  it('keeps focus on the status button after archiving and restoring', async () => {
    // Browsers move focus to <body> when the focused button becomes disabled;
    // jsdom does not, so drop it there explicitly.
    const dropFocusToBody = (): void => {
      const holder = document.createElement('input');
      document.body.append(holder);
      holder.focus();
      holder.remove();
    };
    let resolveArchive: (value: { id: number; status: ListingStatus }) => void = () => {};
    vi.spyOn(listingService, 'updateListingStatus')
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveArchive = resolve;
        }),
      )
      .mockResolvedValueOnce({ id: 1, status: ListingStatus.Active });
    renderProfile([own(1)]);
    const mine = within(await myListingsRegion());
    const button = mine.getByRole('button', { name: 'Снять с публикации' });
    button.focus();
    fireEvent.click(button);
    dropFocusToBody();
    expect(document.body).toHaveFocus();
    resolveArchive({ id: 1, status: ListingStatus.Archived });
    const restore = await mine.findByRole('button', { name: 'Вернуть в публикацию' });
    expect(restore).toBe(button);
    expect(restore).toHaveFocus();
    fireEvent.click(restore);
    dropFocusToBody();
    expect(await mine.findByRole('button', { name: 'Снять с публикации' })).toHaveFocus();
  });

  it('removes a listing after a confirmed deletion and keeps it after cancel', async () => {
    const remove = vi.spyOn(listingService, 'deleteListing').mockResolvedValue(undefined);
    renderProfile([own(1), own(2)]);
    const mine = within(await myListingsRegion());
    const second = mine.getByRole('group', { name: 'Управление объявлением: Комната 2' });

    fireEvent.click(within(second).getByRole('button', { name: 'Удалить' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отмена' }));
    expect(remove).not.toHaveBeenCalled();
    expect(mine.getByRole('heading', { name: 'Комната 2' })).toBeInTheDocument();

    fireEvent.click(within(second).getByRole('button', { name: 'Удалить' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить объявление' }),
    );
    await vi.waitFor(() =>
      expect(mine.queryByRole('heading', { name: 'Комната 2' })).not.toBeInTheDocument(),
    );
    expect(remove).toHaveBeenCalledWith(2);
    expect(mine.getByRole('heading', { name: 'Комната 1' })).toBeInTheDocument();
    expect(mine.getByText('1', { selector: 'span' })).toBeInTheDocument();
  });

  it('drops a listing that was already deleted when its status changes', async () => {
    vi.spyOn(listingService, 'updateListingStatus').mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, data: { code: 'LISTING_NOT_FOUND' } },
    });
    renderProfile([own(1), own(2)]);
    const mine = within(await myListingsRegion());
    const first = mine.getByRole('group', { name: 'Управление объявлением: Комната 1' });
    fireEvent.click(within(first).getByRole('button', { name: 'Снять с публикации' }));
    await vi.waitFor(() =>
      expect(mine.queryByRole('heading', { name: 'Комната 1' })).not.toBeInTheDocument(),
    );
    expect(mine.getByRole('heading', { name: 'Комната 2' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('reports rate limiting', async () => {
    vi.spyOn(listingService, 'updateListingStatus').mockRejectedValue({
      isAxiosError: true,
      response: { status: 429, data: { code: 'TOO_MANY_REQUESTS' } },
    });
    renderProfile([own(1)]);
    const mine = within(await myListingsRegion());
    fireEvent.click(mine.getByRole('button', { name: 'Снять с публикации' }));
    expect(await mine.findByRole('alert')).toHaveTextContent('Слишком много запросов');
  });

  it('treats a 404 on delete as an already deleted listing', async () => {
    vi.spyOn(listingService, 'deleteListing').mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, data: { code: 'LISTING_NOT_FOUND' } },
    });
    renderProfile([own(1), own(2)]);
    const mine = within(await myListingsRegion());
    const second = mine.getByRole('group', { name: 'Управление объявлением: Комната 2' });
    fireEvent.click(within(second).getByRole('button', { name: 'Удалить' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить объявление' }),
    );
    await vi.waitFor(() =>
      expect(mine.queryByRole('heading', { name: 'Комната 2' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('reloads the first page after a deletion when more pages exist', async () => {
    vi.spyOn(listingService, 'deleteListing').mockResolvedValue(undefined);
    const firstPage = Array.from({ length: 12 }, (_, index) => own(index + 1));
    const getMine = renderProfile(firstPage, 13);
    const mine = within(await myListingsRegion());
    expect(getMine).toHaveBeenCalledTimes(1);
    getMine.mockResolvedValueOnce({
      items: [...firstPage.slice(0, 1), ...firstPage.slice(2), own(13)],
      total: 12,
      page: 1,
      limit: 12,
    });
    const second = mine.getByRole('group', { name: 'Управление объявлением: Комната 2' });
    fireEvent.click(within(second).getByRole('button', { name: 'Удалить' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить объявление' }),
    );
    expect(await mine.findByRole('heading', { name: 'Комната 13' })).toBeInTheDocument();
    expect(getMine).toHaveBeenCalledTimes(2);
    expect(getMine).toHaveBeenLastCalledWith(1, 12, expect.anything());
    expect(mine.queryByRole('heading', { name: 'Комната 2' })).not.toBeInTheDocument();
    expect(mine.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });
});
