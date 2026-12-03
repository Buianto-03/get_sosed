import type { LikesRoot, LikeType } from './likesModel';

export const selectLikesForListing = (state: LikesRoot, listingId: number | null): LikeType[] =>
  state.likes.listingId === listingId ? state.likes.likes : [];
