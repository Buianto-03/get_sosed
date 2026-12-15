import { CanceledError } from 'axios';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { afterEach, expect, it, vi } from 'vitest';
import axiosInstance from '@shared/api/client';
import { ListingMutationErrorCode, ListingStatus } from '../model/listingModel';
import { getListingMutationErrorCode } from './listingErrors';
import { listingService } from './listingService';

const originalAdapter = axiosInstance.defaults.adapter;

afterEach(() => {
  axiosInstance.defaults.adapter = originalAdapter;
  vi.restoreAllMocks();
});

const filters = {
  city: '',
  district: '',
  metro: '',
  priceFrom: 0,
  priceTo: 0,
  roomsFrom: 0,
  roomsTo: 0,
  tags: [],
};

const listingPage = { items: [], total: 0, page: 1, limit: 8 };
const listing = {
  id: 1,
  title: null,
  body: null,
  price: null,
  userId: null,
  floor: null,
  rooms: null,
  square: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  status: 'active',
  user: null,
  location: null,
  tags: [],
  photos: [],
};

it('requests own-listing pages with optional limit and cursor and parses the cursor', async () => {
  const get = vi
    .spyOn(axiosInstance, 'get')
    .mockResolvedValueOnce({ data: { items: [], total: 0, limit: 12, nextCursor: null } })
    .mockResolvedValueOnce({ data: { items: [], total: 5, limit: 5, nextCursor: 'abc' } });
  expect(await listingService.getMine()).toEqual({
    items: [],
    total: 0,
    limit: 12,
    nextCursor: null,
  });
  expect(get).toHaveBeenNthCalledWith(1, '/listings/mine', { params: {} });
  expect(await listingService.getMine({ limit: 5, cursor: 'xyz' })).toEqual({
    items: [],
    total: 5,
    limit: 5,
    nextCursor: 'abc',
  });
  expect(get).toHaveBeenNthCalledWith(2, '/listings/mine', {
    params: { limit: 5, cursor: 'xyz' },
  });
});

it.each([
  { data: [] },
  { data: { items: [], total: 0, limit: 12 } },
  { data: { items: [], total: 0, limit: 12, nextCursor: '' } },
  { data: { items: [], total: -1, limit: 12, nextCursor: null } },
  { data: { items: [], total: 0, limit: 51, nextCursor: null } },
])('rejects malformed own-listing response %#', async ({ data }) => {
  vi.spyOn(axiosInstance, 'get').mockResolvedValueOnce({ data });
  await expect(listingService.getMine()).rejects.toThrow();
});

it('requests filtered pages with default and explicit pagination and preserves filters', async () => {
  const post = vi
    .spyOn(axiosInstance, 'post')
    .mockResolvedValueOnce({ data: listingPage })
    .mockResolvedValueOnce({ data: { ...listingPage, page: 3, limit: 4 } });

  expect(await listingService.getFilteredListingsPage(filters)).toEqual(listingPage);
  expect(post).toHaveBeenNthCalledWith(1, '/listings/filters/page', filters, {
    params: { page: 1, limit: 8 },
  });
  expect(await listingService.getFilteredListingsPage(filters, 3, 4)).toEqual({
    ...listingPage,
    page: 3,
    limit: 4,
  });
  expect(post).toHaveBeenNthCalledWith(2, '/listings/filters/page', filters, {
    params: { page: 3, limit: 4 },
  });
});

it.each([
  [],
  { ...listingPage, extra: true },
  { ...listingPage, items: 'invalid' },
  { ...listingPage, total: -1 },
  { ...listingPage, total: Number.MAX_SAFE_INTEGER + 1 },
  { ...listingPage, page: 0 },
  { ...listingPage, page: Number.MAX_SAFE_INTEGER + 1 },
  { ...listingPage, limit: 51 },
  { ...listingPage, items: Array.from({ length: 9 }, () => listing) },
  { ...listingPage, items: [{ ...listing, tags: undefined }] },
])('rejects malformed filtered page response %#', async (data) => {
  vi.spyOn(axiosInstance, 'post').mockResolvedValueOnce({ data });
  await expect(listingService.getFilteredListingsPage(filters)).rejects.toThrow();
});

it('requests fresh listings with default and explicit limits and accepts only an array', async () => {
  const get = vi
    .spyOn(axiosInstance, 'get')
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [] });

  expect(await listingService.getFreshListings()).toEqual([]);
  expect(get).toHaveBeenNthCalledWith(1, '/listings/fresh', { params: { limit: 3 } });
  expect(await listingService.getFreshListings(2)).toEqual([]);
  expect(get).toHaveBeenNthCalledWith(2, '/listings/fresh', { params: { limit: 2 } });

  vi.spyOn(axiosInstance, 'get').mockResolvedValueOnce({ data: { items: [] } });
  await expect(listingService.getFreshListings()).rejects.toThrow();
});

it('parses the canonical listing response fields directly', async () => {
  vi.spyOn(axiosInstance, 'get').mockResolvedValueOnce({
    data: {
      ...listing,
      location: {
        id: 1,
        listingId: listing.id,
        city: null,
        district: null,
        address: null,
        metro: null,
        coordinates: null,
      },
      photos: [{ id: 2, listingId: listing.id, photo: null }],
    },
  });

  await expect(listingService.getListingById(listing.id)).resolves.toMatchObject({
    location: { listingId: listing.id },
    photos: [{ id: 2, listingId: listing.id }],
  });
});

it.each([
  (options: { signal: AbortSignal }) =>
    listingService.getFilteredListingsPage(filters, 1, 8, options),
  (options: { signal: AbortSignal }) => listingService.getFreshListings(3, options),
])('passes request cancellation through to the Axios adapter', async (read) => {
  const controller = new AbortController();
  const adapter = vi.fn(
    (config: InternalAxiosRequestConfig) =>
      new Promise<AxiosResponse>((_resolve, reject) => {
        expect(config.signal).toBe(controller.signal);
        controller.signal.addEventListener('abort', () => reject(new CanceledError('canceled')), {
          once: true,
        });
      }),
  );
  axiosInstance.defaults.adapter = adapter;
  const request = expect(read({ signal: controller.signal })).rejects.toMatchObject({
    code: 'ERR_CANCELED',
  });
  await vi.waitFor(() => expect(adapter).toHaveBeenCalledOnce());
  controller.abort();
  await request;
});

it('sends listing edits as multipart PATCH and parses the updated listing', async () => {
  const patch = vi
    .spyOn(axiosInstance, 'patch')
    .mockResolvedValueOnce({ data: { ...listing, status: 'active' } });
  const data = new FormData();
  data.set('removePhotoIds', '[3]');

  await expect(listingService.updateListing(listing.id, data)).resolves.toMatchObject({
    id: listing.id,
    status: ListingStatus.Active,
  });
  expect(patch).toHaveBeenCalledWith('/listings/1', data, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
});

it('rejects a malformed updated listing', async () => {
  vi.spyOn(axiosInstance, 'patch').mockResolvedValueOnce({ data: { id: 1 } });
  await expect(listingService.updateListing(1, new FormData())).rejects.toThrow();
});

it('changes the listing status and parses the {id,status} response', async () => {
  const patch = vi
    .spyOn(axiosInstance, 'patch')
    .mockResolvedValueOnce({ data: { id: 1, status: 'archived' } })
    .mockResolvedValueOnce({ data: { id: 1, status: 'deleted' } });

  await expect(listingService.updateListingStatus(1, ListingStatus.Archived)).resolves.toEqual({
    id: 1,
    status: ListingStatus.Archived,
  });
  expect(patch).toHaveBeenCalledWith('/listings/1/status', { status: 'archived' });
  await expect(listingService.updateListingStatus(1, ListingStatus.Active)).rejects.toThrow();
});

it('deletes a listing', async () => {
  const remove = vi.spyOn(axiosInstance, 'delete').mockResolvedValueOnce({ status: 204, data: '' });
  await expect(listingService.deleteListing(5)).resolves.toBeUndefined();
  expect(remove).toHaveBeenCalledWith('/listings/5');
});

it.each([
  [403, { code: 'EMAIL_NOT_VERIFIED' }, ListingMutationErrorCode.EmailNotVerified],
  [403, { code: 'FORBIDDEN' }, ListingMutationErrorCode.Forbidden],
  [404, { code: 'LISTING_NOT_FOUND' }, ListingMutationErrorCode.NotFound],
  [404, '', ListingMutationErrorCode.NotFound],
  [400, { code: 'INVALID_LISTING_DATA' }, ListingMutationErrorCode.InvalidData],
  [429, { code: 'TOO_MANY_REQUESTS' }, ListingMutationErrorCode.TooManyRequests],
  [429, 'Too many requests', ListingMutationErrorCode.TooManyRequests],
  [500, { code: 'LISTING_UPDATE_FAILED' }, ListingMutationErrorCode.Unknown],
])('maps a %i mutation response to a readable error code', (status, data, expected) => {
  expect(getListingMutationErrorCode({ isAxiosError: true, response: { status, data } })).toBe(
    expected,
  );
});

it('maps a network failure to the unknown mutation error', () => {
  expect(getListingMutationErrorCode(new Error('offline'))).toBe(ListingMutationErrorCode.Unknown);
});
