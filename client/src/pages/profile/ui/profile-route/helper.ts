import type { Listing, ListingStatusResult } from '@entities/listing/model';

export interface MyListingsState {
  ownerId: number | null;
  items: Listing[];
  total: number;
  nextCursor: string | null;
  loading: boolean;
  error: string;
  loadingMore: boolean;
  loadMoreError: string;
}

export function initialMyListings(ownerId: number | null): MyListingsState {
  return {
    ownerId,
    items: [],
    total: 0,
    nextCursor: null,
    loading: ownerId !== null,
    error: '',
    loadingMore: false,
    loadMoreError: '',
  };
}

export function mergeListings(current: Listing[], incoming: Listing[]): Listing[] {
  return [...new Map([...current, ...incoming].map((listing) => [listing.id, listing])).values()];
}

export function withListingStatus(
  items: Listing[],
  { id, status }: ListingStatusResult,
): Listing[] {
  return items.map((listing) => (listing.id === id ? { ...listing, status } : listing));
}

export function removeListing(state: MyListingsState, listingId: number): MyListingsState {
  const items = state.items.filter((listing) => listing.id !== listingId);
  if (items.length === state.items.length) {
    return state;
  }
  return { ...state, items, total: Math.max(0, state.total - 1) };
}

export function withoutRemoved(items: Listing[], removedIds: ReadonlySet<number>): Listing[] {
  return removedIds.size === 0 ? items : items.filter((listing) => !removedIds.has(listing.id));
}

// The list is empty but the server still has older listings: keep showing a loading state.
export function isAwaitingNextPage(state: MyListingsState): boolean {
  return state.items.length === 0 && state.nextCursor !== null && !state.loadMoreError;
}
