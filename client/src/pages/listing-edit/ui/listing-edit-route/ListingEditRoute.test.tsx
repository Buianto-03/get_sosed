import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listingService } from '@entities/listing/api/listingService';
import {
  likedListingsReducer,
  getListingByIdThunk,
  ListingCondition,
  listingReducer,
  ListingStatus,
  tagCatalogReducer,
  type Listing,
} from '@entities/listing/model';
import authReducer, { setSession } from '@entities/session/model/authSlice';
import { ResendStatus, resendMessages, UserRole } from '@entities/session/model/authModel';
import { emailNotVerifiedMessages } from '@shared/config/messages';
import authService from '@entities/session/api/authService';
import ListingEditRoute from './ListingEditRoute';

const OWNER_ID = 2;
const listing: Listing = {
  id: 7,
  title: 'Комната у парка',
  body: 'Тихие соседи',
  price: 25000,
  userId: OWNER_ID,
  floor: 3,
  rooms: 2,
  square: 18,
  createdAt: '',
  updatedAt: '',
  status: ListingStatus.Active,
  user: { id: OWNER_ID, name: 'Анна' },
  location: {
    id: 1,
    city: 'Казань',
    district: null,
    address: 'Улица, 1',
    metro: 'Центр',
    coordinates: '55.79, 49.12',
    listingId: 7,
  },
  tags: [{ id: 29, name: ListingCondition.PetsAllowed }],
  photos: [
    { id: 11, listingId: 7, photo: 'https://cdn.example/one.webp' },
    { id: 12, listingId: 7, photo: 'https://cdn.example/two.webp' },
  ],
};

function LeaveButton(): JSX.Element {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate('/other')}>
      Уйти со страницы
    </button>
  );
}

function renderRoute(
  userId: number,
  role: UserRole = UserRole.User,
  load: () => Promise<Listing> = async () => listing,
  stored: Listing | null = null,
): void {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      listing: listingReducer,
      likedListings: likedListingsReducer,
      tagCatalog: tagCatalogReducer,
    },
  });
  store.dispatch(
    setSession({
      accessToken: 'token',
      user: {
        id: userId,
        name: 'User',
        email: 'a@b.c',
        roleId: role === UserRole.Admin ? 1 : 2,
        role,
        emailVerifiedAt: '2026-01-01T00:00:00.000Z',
      },
    }),
  );
  if (stored) {
    // The details page already loaded this listing into the store.
    store.dispatch(getListingByIdThunk.pending('details', stored.id));
    store.dispatch(getListingByIdThunk.fulfilled(stored, 'details', stored.id));
  }
  vi.spyOn(listingService, 'getListingById').mockImplementation(load);
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/listings/7/edit']}>
        <Routes>
          <Route path="/listings/:listingId/edit" element={<ListingEditRoute />} />
          <Route path="/listings/:listingId" element={<h1>Страница объявления</h1>} />
          <Route path="/other" element={<h1>Другая страница</h1>} />
        </Routes>
        <LeaveButton />
      </MemoryRouter>
    </Provider>,
  );
}

const continueStep = (): void => {
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }));
};

beforeEach(() => {
  vi.spyOn(listingService, 'getTagsBySearch').mockResolvedValue([
    { id: 73, name: ListingCondition.NonSmoking },
    { id: 29, name: ListingCondition.PetsAllowed },
    { id: 56, name: ListingCondition.QuietEvenings },
    { id: 112, name: ListingCondition.Workspace },
  ]);
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: () => 'blob:new' });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});

describe('ListingEditRoute', () => {
  it('uses the listing already in the store without a spinner or a request', () => {
    const load = vi.fn(async () => listing);
    renderRoute(OWNER_ID, UserRole.User, load, { ...listing, title: 'Из store' });
    expect(screen.getByRole('textbox', { name: 'Название объявления' })).toHaveValue('Из store');
    expect(load).not.toHaveBeenCalled();
  });

  it('loads the listing when the store holds a different one', async () => {
    const load = vi.fn(async () => listing);
    renderRoute(OWNER_ID, UserRole.User, load, { ...listing, id: 8 });
    expect(await screen.findByRole('textbox', { name: 'Название объявления' })).toHaveValue(
      'Комната у парка',
    );
    expect(load).toHaveBeenCalledWith(7, expect.anything());
  });

  it('opens the form prefilled from the listing', async () => {
    renderRoute(OWNER_ID);
    expect(await screen.findByRole('heading', { name: 'Редактирование объявления' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Название объявления' })).toHaveValue('Комната у парка');
    expect(screen.getByRole('textbox', { name: 'Город' })).toHaveValue('Казань');
    expect(screen.getByRole('textbox', { name: 'Адрес' })).toHaveValue('Улица, 1');
    expect(screen.getByRole('spinbutton', { name: 'Площадь комнаты, м²' })).toHaveValue(18);
    continueStep();
    expect(screen.getByRole('spinbutton', { name: 'Цена за месяц, ₽' })).toHaveValue(25000);
    expect(screen.getByRole('textbox', { name: 'Описание' })).toHaveValue('Тихие соседи');
    expect(screen.getByRole('checkbox', { name: 'Питомцы разрешены' })).toBeChecked();
    continueStep();
    expect(screen.getByRole('img', { name: 'Сохранённое фото 1' })).toHaveAttribute(
      'src',
      'https://cdn.example/one.webp',
    );
    expect(screen.getByRole('img', { name: 'Сохранённое фото 2' })).toBeInTheDocument();
  });

  it('sends removed photo ids with new files and opens the listing after saving', async () => {
    const update = vi.spyOn(listingService, 'updateListing').mockResolvedValue(listing);
    renderRoute(OWNER_ID);
    await screen.findByRole('heading', { name: 'Редактирование объявления' });
    continueStep();
    continueStep();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить сохранённое фото 1' }));
    expect(screen.getByText('Будет удалено')).toBeInTheDocument();
    const file = new File(['photo'], 'new.webp', { type: 'image/webp' });
    fireEvent.change(screen.getByLabelText('Выбрать фото · выбор файлов'), {
      target: { files: [file] },
    });
    continueStep();
    expect(screen.getByText('Фотографии', { selector: 'dt' }).nextElementSibling).toHaveTextContent('2');
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));

    expect(await screen.findByRole('heading', { name: 'Страница объявления' })).toBeInTheDocument();
    expect(update).toHaveBeenCalledOnce();
    const [id, data] = update.mock.calls[0];
    expect(id).toBe(7);
    expect(data.get('removePhotoIds')).toBe('[11]');
    expect(data.getAll('files')).toEqual([file]);
    expect(data.get('title')).toBe('Комната у парка');
    expect(data.get('square')).toBe('18');
    expect(data.get('tagIds')).toBe('[29]');
    expect(data.get('coordinates')).toBe('55.79, 49.12');
  });

  it('keeps the first stored photo as main and hides main selection for new uploads', async () => {
    renderRoute(OWNER_ID);
    await screen.findByRole('heading', { name: 'Редактирование объявления' });
    continueStep();
    continueStep();
    fireEvent.change(screen.getByLabelText('Выбрать фото · выбор файлов'), {
      target: { files: [new File(['photo'], 'new.webp', { type: 'image/webp' })] },
    });
    expect(screen.getAllByText('Главное фото')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Сделать главным фото/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Главное фото: new.webp' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить сохранённое фото 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить сохранённое фото 2' }));
    expect(screen.getByRole('button', { name: 'Главное фото: new.webp' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getAllByText('Главное фото')).toHaveLength(1);
  });

  it('omits coordinates when the address changed and geocoding failed', async () => {
    const update = vi.spyOn(listingService, 'updateListing').mockResolvedValue(listing);
    renderRoute(OWNER_ID);
    await screen.findByRole('heading', { name: 'Редактирование объявления' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Адрес' }), {
      target: { value: 'Другая улица, 5' },
    });
    continueStep();
    continueStep();
    continueStep();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
    await screen.findByRole('heading', { name: 'Страница объявления' });
    const [, data] = update.mock.calls[0];
    expect(data.get('address')).toBe('Другая улица, 5');
    expect(data.has('coordinates')).toBe(false);
  });

  it('does not navigate when the page was left before saving finished', async () => {
    let finish: (value: Listing) => void = () => undefined;
    const update = vi.spyOn(listingService, 'updateListing').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    renderRoute(OWNER_ID);
    await screen.findByRole('heading', { name: 'Редактирование объявления' });
    continueStep();
    continueStep();
    continueStep();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
    await vi.waitFor(() => expect(update).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', { name: 'Уйти со страницы' }));
    expect(screen.getByRole('heading', { name: 'Другая страница' })).toBeInTheDocument();
    await act(async () => {
      finish(listing);
    });
    expect(screen.getByRole('heading', { name: 'Другая страница' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Страница объявления' })).not.toBeInTheDocument();
  });

  it('requires at least one photo after removing the stored ones', async () => {
    const update = vi.spyOn(listingService, 'updateListing');
    renderRoute(OWNER_ID);
    await screen.findByRole('heading', { name: 'Редактирование объявления' });
    continueStep();
    continueStep();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить сохранённое фото 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить сохранённое фото 2' }));
    continueStep();
    expect(screen.getByRole('alert')).toHaveTextContent('Добавьте от 1 до 10 фото');
    expect(screen.getByRole('heading', { name: 'Фотографии объявления' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Вернуть сохранённое фото 2' }));
    continueStep();
    expect(screen.getByRole('heading', { name: 'Проверьте объявление' })).toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
  });

  it('limits new uploads to the free slots and rejects more than ten photos in total', async () => {
    renderRoute(OWNER_ID);
    await screen.findByRole('heading', { name: 'Редактирование объявления' });
    continueStep();
    continueStep();
    const upload = (count: number, prefix: string): void => {
      fireEvent.change(screen.getByLabelText('Выбрать фото · выбор файлов'), {
        target: {
          files: Array.from(
            { length: count },
            (_, index) => new File(['photo'], `${prefix}-${index}.webp`, { type: 'image/webp' }),
          ),
        },
      });
    };
    upload(9, 'new');
    expect(screen.getAllByRole('button', { name: /^Удалить фото: / })).toHaveLength(8);

    fireEvent.click(screen.getByRole('button', { name: 'Удалить сохранённое фото 1' }));
    upload(1, 'extra');
    expect(screen.getAllByRole('button', { name: /^Удалить фото: / })).toHaveLength(9);
    fireEvent.click(screen.getByRole('button', { name: 'Вернуть сохранённое фото 1' }));
    continueStep();
    expect(screen.getByRole('alert')).toHaveTextContent('Добавьте от 1 до 10 фото');
    expect(screen.queryByRole('heading', { name: 'Проверьте объявление' })).not.toBeInTheDocument();
  });

  it('shows the email verification message when saving is rejected', async () => {
    vi.spyOn(listingService, 'updateListing').mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: { code: 'EMAIL_NOT_VERIFIED' } },
    });
    renderRoute(OWNER_ID);
    await screen.findByRole('heading', { name: 'Редактирование объявления' });
    continueStep();
    continueStep();
    continueStep();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Не удалось сохранить изменения');
    expect(alert).toHaveTextContent(emailNotVerifiedMessages.publishWithAction);
    const resend = vi.spyOn(authService, 'resendVerification').mockResolvedValue();
    fireEvent.click(within(alert).getByRole('button', { name: 'Отправить письмо ещё раз' }));
    expect(await within(alert).findByRole('status')).toHaveTextContent(
      resendMessages[ResendStatus.Sent],
    );
    expect(resend).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another user', 9, UserRole.User],
    ['an admin', 1, UserRole.Admin],
  ])('does not open the form for %s', async (_name, userId, role) => {
    renderRoute(userId, role);
    expect(
      await screen.findByRole('heading', { name: 'Нет доступа к редактированию' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Название объявления' })).not.toBeInTheDocument();
  });

  it('shows not found for a missing listing', async () => {
    renderRoute(OWNER_ID, UserRole.User, () =>
      Promise.reject(
        Object.assign(new Error('Not found'), {
          isAxiosError: true,
          response: { status: 404, data: { code: 'LISTING_NOT_FOUND' } },
        }),
      ),
    );
    expect(await screen.findByRole('heading', { name: 'Объявление не найдено' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Название объявления' })).not.toBeInTheDocument();
  });
});
