import type { Listing, ListingDetailStatus, ListingSearchState, ListingState } from './listingModel';

export const selectChosenListing = (state: { listing: ListingState }): Listing | null =>
  state.listing.chosenListing;

export const selectListingDetailStatus = (state: { listing: ListingState }): ListingDetailStatus =>
  state.listing.detailStatus;

export const selectListingSearch = (state: { listing: ListingState }): ListingSearchState =>
  state.listing.search;

export const selectSearchHasMore = (state: { listing: ListingState }): boolean => {
  const { page, limit, total } = state.listing.search;
  return page > 0 && page * limit < total;
};
