import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { listingService } from '@entities/listing/api/listingService';
import {
  ListingCondition,
  listingReducer,
  tagCatalogReducer,
  type Listing,
  ListingStatus,
} from '@entities/listing/model';
import ListingCreateRoute from './ListingCreateRoute';

const created: Listing = {
  id: 5,
  status: ListingStatus.Active,
  title: 'Комната',
  body: 'Описание',
  price: 25000,
  userId: 1,
  floor: 3,
  rooms: 2,
  square: 18,
  createdAt: '',
  updatedAt: '',
  user: null,
  location: null,
};

function LeaveButton(): JSX.Element {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate('/other')}>
      Уйти со страницы
    </button>
  );
}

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

it('does not navigate when the page was left before publication finished', async () => {
  let finish: (value: Listing) => void = () => undefined;
  const create = vi.spyOn(listingService, 'createListing').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const store = configureStore({
    reducer: { listing: listingReducer, tagCatalog: tagCatalogReducer },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/listings/new']}>
        <Routes>
          <Route path="/listings/new" element={<ListingCreateRoute />} />
          <Route path="/listings/:listingId" element={<h1>Страница объявления</h1>} />
          <Route path="/other" element={<h1>Другая страница</h1>} />
        </Routes>
        <LeaveButton />
      </MemoryRouter>
    </Provider>,
  );

  const fill = (role: string, name: string, value: string): void => {
    fireEvent.change(screen.getByRole(role, { name }), { target: { value } });
  };
  fill('textbox', 'Название объявления', 'Комната');
  fill('textbox', 'Город', 'Казань');
  fill('textbox', 'Адрес', 'Улица, 1');
  fill('spinbutton', 'Площадь комнаты, м²', '18');
  fill('spinbutton', 'Количество комнат', '2');
  fill('spinbutton', 'Этаж', '3');
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }));
  await screen.findByRole('checkbox', { name: 'Питомцы разрешены' });
  fill('spinbutton', 'Цена за месяц, ₽', '25000');
  fill('textbox', 'Описание', 'Описание');
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }));
  fireEvent.change(screen.getByLabelText('Выбрать фото · выбор файлов'), {
    target: { files: [new File(['photo'], 'room.webp', { type: 'image/webp' })] },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }));
  fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));
  await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());

  fireEvent.click(screen.getByRole('button', { name: 'Уйти со страницы' }));
  expect(screen.getByRole('heading', { name: 'Другая страница' })).toBeInTheDocument();
  await act(async () => {
    finish(created);
  });
  expect(screen.getByRole('heading', { name: 'Другая страница' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Страница объявления' })).not.toBeInTheDocument();
});
