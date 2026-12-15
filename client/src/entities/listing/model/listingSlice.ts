import { createSlice } from '@reduxjs/toolkit';
import { isRequestCanceled } from '@shared/api/cancellation';
import {
  deleteListingThunk,
  getListingByIdThunk,
  getFilteredListingsThunk,
  getTopListingsThunk,
  updateListingStatusThunk,
  updateListingThunk,
} from './listingThunk';
import {
  ListingDetailStatus,
  ListingMutationErrorCode,
  ListingStatus,
  type Listing,
  type ListingState,
} from './listingModel';

const initialState: ListingState = {
  search: {
    items: [],
    total: 0,
    page: 0,
    limit: 8,
    searchKey: null,
    loading: false,
    error: null,
    loadingMore: false,
    loadMoreError: null,
    requestId: null,
  },
  chosenListing: null,
  populars: [],
  detailStatus: ListingDetailStatus.Idle,
  detailRequestId: null,
};

// Catalog collections (search and top) only contain active listings. Removing a search
// result shifts the server pages, so the collection is dropped and the next search view
// loads the first page again instead of skipping an item on load-more.
function removeFromCatalog(state: ListingState, id: Listing['id']): void {
  if (state.search.items.some((item) => item.id === id)) {
    state.search = { ...initialState.search, limit: state.search.limit };
  }
  const popular = state.populars.findIndex((item) => item.id === id);
  if (popular !== -1) {
    state.populars.splice(popular, 1);
  }
}

// The listing no longer exists (deleted here, or already gone on the server).
// Idle (not NotFound): the page that acted on the listing navigates away right after.
function dropListing(state: ListingState, id: Listing['id']): void {
  if (state.chosenListing?.id === id) {
    state.chosenListing = null;
    state.detailRequestId = null;
    state.detailStatus = ListingDetailStatus.Idle;
  }
  removeFromCatalog(state, id);
}

function replaceInCatalog(state: ListingState, listing: Listing): void {
  if (listing.status === ListingStatus.Archived) {
    removeFromCatalog(state, listing.id);
    return;
  }
  // Only a collection holding the listing gets a new array, so the other's cards keep their props.
  [state.search.items, state.populars].forEach((items) => {
    const index = items.findIndex((item) => item.id === listing.id);
    if (index !== -1) {
      items[index] = listing;
    }
  });
}

export const listingSlice = createSlice({
  name: 'listing',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(getFilteredListingsThunk.pending, (state, action) => {
        const { search } = state;
        const { searchKey, page, limit } = action.meta.arg;
        if (search.searchKey !== searchKey) {
          search.items = [];
          search.total = 0;
          search.page = 0;
        }
        search.searchKey = searchKey;
        search.limit = limit;
        search.loading = page === 1;
        search.loadingMore = page > 1;
        search.error = null;
        search.loadMoreError = null;
        search.requestId = action.meta.requestId;
      })
      .addCase(getFilteredListingsThunk.fulfilled, (state, action) => {
        const { search } = state;
        if (
          search.requestId !== action.meta.requestId ||
          search.searchKey !== action.meta.arg.searchKey
        ) {
          return;
        }
        const { items, total, page, limit } = action.payload;
        const previous = action.meta.arg.page === 1 ? [] : search.items;
        search.items = [
          ...new Map([...previous, ...items].map((item) => [item.id, item])).values(),
        ];
        search.total = total;
        search.page = page;
        search.limit = limit;
        search.loading = false;
        search.loadingMore = false;
        search.requestId = null;
      })
      .addCase(getFilteredListingsThunk.rejected, (state, action) => {
        const { search } = state;
        if (
          search.requestId !== action.meta.requestId ||
          search.searchKey !== action.meta.arg.searchKey
        ) {
          return;
        }
        search.loading = false;
        search.loadingMore = false;
        search.requestId = null;
        if (!action.meta.aborted && !isRequestCanceled(action.error)) {
          if (action.meta.arg.page === 1) {
            search.error = 'Не удалось загрузить объявления.';
          } else {
            search.loadMoreError = 'Не удалось загрузить следующие объявления.';
          }
        }
      })
      .addCase(getListingByIdThunk.pending, (state, action) => {
        if (state.chosenListing?.id !== action.meta.arg) {
          state.chosenListing = null;
        }
        state.detailStatus = ListingDetailStatus.Loading;
        state.detailRequestId = action.meta.requestId;
      })
      .addCase(getListingByIdThunk.fulfilled, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) {
          return;
        }
        state.detailRequestId = null;
        state.chosenListing = action.payload;
        state.detailStatus = ListingDetailStatus.Ready;
      })
      .addCase(getListingByIdThunk.rejected, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) {
          return;
        }
        state.detailRequestId = null;
        if (action.meta.aborted || isRequestCanceled(action.error)) {
          state.detailStatus = state.chosenListing
            ? ListingDetailStatus.Ready
            : ListingDetailStatus.Idle;
        } else {
          state.detailStatus =
            action.payload === 404 ? ListingDetailStatus.NotFound : ListingDetailStatus.Error;
        }
      })
      .addCase(getTopListingsThunk.fulfilled, (state, action) => {
        state.populars = action.payload;
      })
      .addCase(updateListingThunk.fulfilled, (state, action) => {
        if (state.chosenListing?.id === action.payload.id) {
          state.chosenListing = action.payload;
        }
        replaceInCatalog(state, action.payload);
      })
      .addCase(updateListingStatusThunk.fulfilled, (state, action) => {
        const { id, status } = action.payload;
        if (state.chosenListing?.id === id) {
          state.chosenListing.status = status;
        }
        if (status === ListingStatus.Archived) {
          removeFromCatalog(state, id);
        } else {
          const item = state.search.items.find((candidate) => candidate.id === id);
          if (item) {
            item.status = status;
          }
        }
      })
      .addCase(updateListingStatusThunk.rejected, (state, action) => {
        if (action.payload === ListingMutationErrorCode.NotFound) {
          dropListing(state, action.meta.arg.id);
        }
      })
      .addCase(deleteListingThunk.fulfilled, (state, action) => {
        dropListing(state, action.payload);
      });
  },
});
export default listingSlice.reducer;
