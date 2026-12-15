import { configureStore } from '@reduxjs/toolkit';
import { describe, expect, it, vi } from 'vitest';
import axiosInstance from '@shared/api/client';
import { postListingThunk } from './thunks';

describe('postListingThunk', () => {
  it('rejects with EMAIL_NOT_VERIFIED for the coded 403', async () => {
    vi.spyOn(axiosInstance, 'post').mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: { code: 'EMAIL_NOT_VERIFIED' } },
    });
    const store = configureStore({ reducer: {} });
    await expect(store.dispatch(postListingThunk(new FormData())).unwrap()).rejects.toBe(
      'EMAIL_NOT_VERIFIED',
    );
    vi.restoreAllMocks();
  });
});
