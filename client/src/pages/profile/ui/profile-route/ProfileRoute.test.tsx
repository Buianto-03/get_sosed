import React from 'react';
import {
  fireEvent,
  render,
  screen,
  within,
  type BoundFunctions,
  type queries,
} from '@testing-library/react';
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
  type OwnListingPage,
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
  nextCursor: string | null = null,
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
    limit: 12,
    nextCursor,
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
    expect(
      within(second).getByRole('button', { name: 'Вернуть в публикацию' }),
    ).toBeInTheDocument();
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

  async function deleteListing(mine: BoundFunctions<typeof queries>, id: number): Promise<void> {
    const card = mine.getByRole('group', { name: `Управление объявлением: Комната ${id}` });
    fireEvent.click(within(card).getByRole('button', { name: 'Удалить' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить объявление' }),
    );
    await vi.waitFor(() =>
      expect(mine.queryByRole('heading', { name: `Комната ${id}` })).not.toBeInTheDocument(),
    );
  }

  it('keeps loaded cards without reloading after a deletion when more pages exist', async () => {
    vi.spyOn(listingService, 'deleteListing').mockResolvedValue(undefined);
    const firstPage = Array.from({ length: 12 }, (_, index) => own(index + 1));
    const getMine = renderProfile(firstPage, 13, 'c1');
    const mine = within(await myListingsRegion());
    await deleteListing(mine, 2);
    expect(getMine).toHaveBeenCalledTimes(1);
    expect(getMine).toHaveBeenCalledWith({ limit: 12 }, expect.anything());
    expect(mine.getAllByRole('heading', { name: /^Комната/ })).toHaveLength(11);
    expect(screen.queryByText(/Загрузка/)).not.toBeInTheDocument();
    expect(mine.getByText('12', { selector: 'span' })).toBeInTheDocument();
    expect(mine.getByRole('button', { name: 'Показать ещё' })).toBeInTheDocument();
    expect(document.body).not.toHaveFocus();
  });

  it('passes the cursor when showing more', async () => {
    const firstPage = Array.from({ length: 12 }, (_, index) => own(index + 1));
    const getMine = renderProfile(firstPage, 13, 'c1');
    const mine = within(await myListingsRegion());
    getMine.mockResolvedValueOnce({ items: [own(13)], total: 13, limit: 12, nextCursor: null });
    fireEvent.click(mine.getByRole('button', { name: 'Показать ещё' }));
    expect(await mine.findByRole('heading', { name: 'Комната 13' })).toBeInTheDocument();
    expect(getMine).toHaveBeenLastCalledWith({ limit: 12, cursor: 'c1' }, expect.anything());
    expect(mine.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });

  it('applies a load-more response that was in flight during a deletion', async () => {
    vi.spyOn(listingService, 'deleteListing').mockResolvedValue(undefined);
    const firstPage = Array.from({ length: 12 }, (_, index) => own(index + 1));
    const getMine = renderProfile(firstPage, 13, 'c1');
    const mine = within(await myListingsRegion());
    let resolveNext: (page: OwnListingPage) => void = () => {};
    getMine.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveNext = resolve;
      }),
    );
    fireEvent.click(mine.getByRole('button', { name: 'Показать ещё' }));
    await deleteListing(mine, 2);
    // The server counted before the delete committed: the count must not come back up.
    resolveNext({ items: [own(2), own(13)], total: 13, limit: 12, nextCursor: null });
    expect(await mine.findByRole('heading', { name: 'Комната 13' })).toBeInTheDocument();
    expect(mine.getByText('12', { selector: 'span' })).toBeInTheDocument();
    expect(mine.queryByRole('heading', { name: 'Комната 2' })).not.toBeInTheDocument();
    expect(getMine).toHaveBeenCalledTimes(2);
  });

  it('loads the next page automatically when every loaded card is deleted', async () => {
    vi.spyOn(listingService, 'deleteListing').mockResolvedValue(undefined);
    const getMine = renderProfile([own(1)], 2, 'c1');
    const mine = within(await myListingsRegion());
    let resolveNext: (page: OwnListingPage) => void = () => {};
    getMine.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveNext = resolve;
      }),
    );
    await deleteListing(mine, 1);
    expect(
      await screen.findByRole('status', { name: 'Загрузка: Мои объявления' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Здесь будут ваши объявления')).not.toBeInTheDocument();
    expect(getMine).toHaveBeenLastCalledWith({ limit: 12, cursor: 'c1' }, expect.anything());
    resolveNext({ items: [own(2)], total: 1, limit: 12, nextCursor: null });
    expect(await mine.findByRole('heading', { name: 'Комната 2' })).toBeInTheDocument();
    expect(getMine).toHaveBeenCalledTimes(2);
  });

  it('moves focus to the section heading when a focused delete removes the card', async () => {
    vi.spyOn(listingService, 'deleteListing').mockResolvedValue(undefined);
    renderProfile([own(1), own(2)], 2, null);
    const mine = within(await myListingsRegion());
    const card = mine.getByRole('group', { name: 'Управление объявлением: Комната 1' });
    const trigger = within(card).getByRole('button', { name: 'Удалить' });
    // Browsers focus a button on click; fireEvent alone does not.
    trigger.focus();
    fireEvent.click(trigger);
    const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить объявление' });
    confirm.focus();
    fireEvent.click(confirm);
    await vi.waitFor(() =>
      expect(mine.queryByRole('heading', { name: 'Комната 1' })).not.toBeInTheDocument(),
    );
    expect(mine.getByRole('heading', { name: 'Мои объявления' })).toHaveFocus();
  });

  it('moves focus to the section heading when the last loaded card is deleted', async () => {
    vi.spyOn(listingService, 'deleteListing').mockResolvedValue(undefined);
    const getMine = renderProfile([own(1)], 2, 'c1');
    const mine = within(await myListingsRegion());
    getMine.mockReturnValueOnce(new Promise(() => {}));
    await deleteListing(mine, 1);
    expect(mine.getByRole('heading', { name: 'Мои объявления' })).toHaveFocus();
  });

  it('shows only the error and retry when the automatic next page fails', async () => {
    vi.spyOn(listingService, 'deleteListing').mockResolvedValue(undefined);
    const getMine = renderProfile([own(1)], 2, 'c1');
    const mine = within(await myListingsRegion());
    getMine.mockRejectedValueOnce(new Error('offline'));
    await deleteListing(mine, 1);
    expect(await mine.findByRole('alert')).toHaveTextContent('Не удалось загрузить следующие');
    expect(screen.queryByText('Здесь будут ваши объявления')).not.toBeInTheDocument();
    getMine.mockResolvedValueOnce({ items: [own(2)], total: 1, limit: 12, nextCursor: null });
    fireEvent.click(mine.getByRole('button', { name: 'Повторить загрузку' }));
    expect(await mine.findByRole('heading', { name: 'Комната 2' })).toBeInTheDocument();
  });
});
