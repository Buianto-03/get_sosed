import { createAsyncThunk } from '@reduxjs/toolkit';
import { listingService } from '@entities/listing/api/listingService';
import { getListingMutationErrorCode } from '@entities/listing/api/listingErrors';
import type { Listing, ListingMutationErrorCode } from '@entities/listing/model';

// Update, status and delete thunks live in entities/listing/model/listingThunk.ts so the
// listing and saved-listing slices can invalidate their collections on success.
export const postListingThunk = createAsyncThunk<
  Listing,
  FormData,
  { rejectValue: ListingMutationErrorCode }
>('listings/postListing', async (data, { rejectWithValue }) => {
  try {
    return await listingService.createListing(data);
  } catch (error) {
    return rejectWithValue(getListingMutationErrorCode(error));
  }
});
