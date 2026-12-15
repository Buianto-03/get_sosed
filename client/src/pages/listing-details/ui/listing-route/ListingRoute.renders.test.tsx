import React, { type ReactNode } from 'react';
import { act, render, screen } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { UserRole } from '@entities/session/model/authModel';
import { listingService } from '@entities/listing/api/listingService';
import {
  type Listing,
  listingReducer,
  likedListingsReducer,
  getLikedListingsThunk,
  ListingStatus,
} from '@entities/listing/model';
import likeService from '@entities/like/api/likeService';
import likesReducer from '@entities/like/model/likesSlice';
import authReducer, { setSession } from '@entities/session/model/authSlice';
import { removeSavedListingThunk } from '@features/liked-listings/model';
import type * as EnvModule from '@shared/config/env';
import ListingRoute from './ListingRoute';

const map = vi.hoisted(() => ({ geometries: [] as unknown[] }));

vi.mock('@shared/config/env', async (importOriginal) => ({
  ...(await importOriginal<typeof EnvModule>()),
  YANDEX_API_KEY: 'test-key',
}));

vi.mock('@pbe/react-yandex-maps', () => ({
  YMaps: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Map: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Placemark: ({ geometry }: { geometry: unknown }) => {
    map.geometries.push(geometry);
    return null;
  },
}));

const listing: Listing = {
  id: 7,
  status: ListingStatus.Active,
  title: 'Комната',
  price: 20000,
  userId: 2,
  body: null,
  floor: null,
  rooms: null,
  square: null,
  createdAt: '',
  updatedAt: '',
  user: null,
  location: {
    id: 1,
    city: 'Москва',
    district: null,
    address: null,
    metro: null,
    coordinates: '55.75, 37.61',
    listingId: 7,
  },
  photos: [{ id: 1, listingId: 7, photo: '/one.jpg' }],
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  map.geometries = [];
});

it('keeps the map placemark and gallery observer when only the saved state changes', async () => {
  const observers = vi.fn();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor() {
        observers();
      }

      observe = vi.fn();

      disconnect = vi.fn();
    },
  );
  const store = configureStore({
    reducer: {
      auth: authReducer,
      likedListings: likedListingsReducer,
      listing: listingReducer,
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
        roleId: 1,
        role: UserRole.User,
        emailVerifiedAt: '2026-01-01T00:00:00.000Z',
      },
    }),
  );
  vi.spyOn(listingService, 'getLikedListings').mockResolvedValue([
    { id: 15, listingId: listing.id, userId: 1, listing },
  ]);
  await store.dispatch(getLikedListingsThunk()).unwrap();
  vi.spyOn(listingService, 'getListingById').mockResolvedValue(listing);
  vi.spyOn(likeService, 'getLikesByListingId').mockResolvedValue([]);
  vi.spyOn(likeService, 'deleteLike').mockResolvedValue({ listingId: listing.id, deleted: true });
  const onRender = vi.fn();
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/listings/7']}>
        <Routes>
          <Route
            path="/listings/:listingId"
            element={
              <React.Profiler id="listing" onRender={onRender}>
                <ListingRoute />
              </React.Profiler>
            }
          />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
  expect(await screen.findByText('Пока никто не сохранил объявление')).toBeInTheDocument();
  const geometries = map.geometries.length;
  const observerCount = observers.mock.calls.length;
  expect(geometries).toBeGreaterThan(0);
  expect(observerCount).toBeGreaterThan(0);
  onRender.mockClear();

  await act(async () => {
    await store.dispatch(removeSavedListingThunk(listing.id)).unwrap();
  });

  // The page itself re-renders for the saved toggle; the map and gallery do not.
  expect(onRender).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'В избранное' })).toBeEnabled();
  expect(map.geometries).toHaveLength(geometries);
  expect(observers).toHaveBeenCalledTimes(observerCount);
});
