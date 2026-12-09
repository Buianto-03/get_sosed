import { isAxiosError } from 'axios';
import { createAsyncThunk } from '@reduxjs/toolkit';
import { listingService } from '@entities/listing/api/listingService';

export const postListingThunk = createAsyncThunk(
  'listings/postListing',
  async (data: FormData, { rejectWithValue }) => {
    try {
      return await listingService.createListing(data);
    } catch (error) {
      if (
        isAxiosError<{ code?: string }>(error) &&
        error.response?.status === 403 &&
        error.response.data?.code === 'EMAIL_NOT_VERIFIED'
      ) {
        return rejectWithValue('EMAIL_NOT_VERIFIED');
      }
      throw error;
    }
  },
);
