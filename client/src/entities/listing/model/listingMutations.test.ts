import { describe, expect, it } from 'vitest';
import {
  ListingDetailStatus,
  ListingStatus,
  type Listing,
  type ListingSearchRequest,
} from './listingModel';
import likedListingsReducer from './likedListingsSlice';
import { getLikedListingsThunk } from './likedListingsThunk';
import listingReducer from './listingSlice';
import {
  deleteListingThunk,
  getFilteredListingsThunk,
  getListingByIdThunk,
  getTopListingsThunk,
  updateListingStatusThunk,
  updateListingThunk,
} from './listingThunk';

const listing = (id: number, title = `Комната ${id}`): Listing => ({
  id,
  title,
  body: null,
  price: 20000,
  userId: 1,
  floor: null,
  rooms: null,
  square: null,
  createdAt: '',
  updatedAt: '',
  status: ListingStatus.Active,
  user: null,
  location: null,
});

const request: ListingSearchRequest = {
  searchKey: '',
  page: 1,
  limit: 8,
  filters: {
    city: '',
    district: '',
    metro: '',
    priceFrom: 0,
    priceTo: 0,
    roomsFrom: 0,
    roomsTo: 0,
    tags: [],
  },
};

function loadedState(): ReturnType<typeof listingReducer> {
  let state = listingReducer(undefined, getFilteredListingsThunk.pending('search', request));
  state = listingReducer(
    state,
    getFilteredListingsThunk.fulfilled(
      { items: [listing(1), listing(2)], total: 2, page: 1, limit: 8 },
      'search',
      request,
    ),
  );
  state = listingReducer(state, getTopListingsThunk.fulfilled([listing(1)], 'top'));
  state = listingReducer(state, getListingByIdThunk.pending('detail', 1));
  return listingReducer(state, getListingByIdThunk.fulfilled(listing(1), 'detail', 1));
}

describe('listing mutations', () => {
  it('archives a listing in the details state and removes it from catalog collections', () => {
    const state = listingReducer(
      loadedState(),
      updateListingStatusThunk.fulfilled({ id: 1, status: ListingStatus.Archived }, 'status', {
        id: 1,
        status: ListingStatus.Archived,
      }),
    );
    expect(state.chosenListing?.status).toBe(ListingStatus.Archived);
    expect(state.search.items.map(({ id }) => id)).toEqual([2]);
    expect(state.search.total).toBe(1);
    expect(state.populars).toEqual([]);
  });

  it('replaces an edited listing everywhere it is shown', () => {
    const edited = { ...listing(1, 'Новая комната') };
    const state = listingReducer(
      loadedState(),
      updateListingThunk.fulfilled(edited, 'update', { id: 1, data: new FormData() }),
    );
    expect(state.chosenListing?.title).toBe('Новая комната');
    expect(state.search.items[0].title).toBe('Новая комната');
    expect(state.populars[0].title).toBe('Новая комната');
  });

  it('clears the deleted details and removes the listing from catalog collections', () => {
    const state = listingReducer(loadedState(), deleteListingThunk.fulfilled(1, 'delete', 1));
    expect(state.chosenListing).toBeNull();
    expect(state.detailStatus).toBe(ListingDetailStatus.NotFound);
    expect(state.search.items.map(({ id }) => id)).toEqual([2]);
    expect(state.populars).toEqual([]);
  });

  it('keeps collections unchanged when a mutation fails', () => {
    const before = loadedState();
    const state = listingReducer(
      before,
      deleteListingThunk.rejected(null, 'delete', 1, undefined),
    );
    expect(state).toBe(before);
  });

  it('updates and removes saved listings after status changes and deletion', () => {
    let saved = likedListingsReducer(undefined, getLikedListingsThunk.pending('saved'));
    saved = likedListingsReducer(
      saved,
      getLikedListingsThunk.fulfilled(
        [
          { id: 10, listingId: 1, userId: 1, listing: listing(1) },
          { id: 11, listingId: 2, userId: 1, listing: listing(2) },
        ],
        'saved',
      ),
    );
    saved = likedListingsReducer(
      saved,
      updateListingStatusThunk.fulfilled({ id: 1, status: ListingStatus.Archived }, 'status', {
        id: 1,
        status: ListingStatus.Archived,
      }),
    );
    expect(saved.items[0].listing.status).toBe(ListingStatus.Archived);

    saved = likedListingsReducer(saved, deleteListingThunk.fulfilled(2, 'delete', 2));
    expect(saved.items.map(({ listingId }) => listingId)).toEqual([1]);
    expect(saved.savedIds).toEqual([1]);
  });
});
