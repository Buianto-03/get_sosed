import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { listingService } from '@entities/listing/api/listingService';
import {
  type Listing,
  likedListingsReducer,
  listingReducer,
  ListingStatus,
  tagCatalogReducer,
} from '@entities/listing/model';
import authReducer from '@entities/session/model/authSlice';
import SearchRoute from './SearchRoute';

const filterForm = vi.hoisted(() => ({ renders: 0 }));

// Counts renders of the desktop filter form; the drawer copy stays closed.
vi.mock('@features/listing-filter/ui/FilterForm', () => ({
  FilterForm: () => {
    filterForm.renders += 1;
    return null;
  },
}));

const listing = (id: number): Listing => ({
  id,
  status: ListingStatus.Active,
  title: `Результат ${id}`,
  price: 20000,
  userId: 2,
  body: null,
  floor: null,
  rooms: null,
  square: null,
  createdAt: '',
  updatedAt: '',
  user: null,
  location: null,
});

afterEach(() => {
  vi.restoreAllMocks();
  filterForm.renders = 0;
});

it('does not re-render the filters while results load', async () => {
  vi.spyOn(listingService, 'getTagsBySearch').mockResolvedValue([]);
  vi.spyOn(listingService, 'getFilteredListingsPage')
    .mockResolvedValueOnce({
      items: Array.from({ length: 8 }, (_, index) => listing(index + 1)),
      total: 9,
      page: 1,
      limit: 8,
    })
    .mockResolvedValueOnce({ items: [listing(9)], total: 9, page: 2, limit: 8 });
  const store = configureStore({
    reducer: {
      auth: authReducer,
      listing: listingReducer,
      likedListings: likedListingsReducer,
      tagCatalog: tagCatalogReducer,
    },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/listings?city=Казань']}>
        <Routes>
          <Route path="/listings" element={<SearchRoute />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
  await screen.findByRole('heading', { name: 'Результат 8' });
  filterForm.renders = 0;

  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  await screen.findByRole('heading', { name: 'Результат 9' });

  expect(filterForm.renders).toBe(0);
});
