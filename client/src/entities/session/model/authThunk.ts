import { createAsyncThunk } from '@reduxjs/toolkit';
import authService from '../api/authService';
import { getAuthErrorInfo } from '../api/authErrors';

export const STARTUP_RETRY_CAP_MS = 30_000;
export const STARTUP_RETRY_DEFAULT_MS = 1_000;
export const REFRESH_RATE_LIMITED = 'TOO_MANY_REQUESTS';

// Keeps the current session when refreshing fails; only a success updates the user.
export const refreshSessionThunk = createAsyncThunk('auth/refreshSession', () =>
  authService.checkAuth(),
);

// A 429 keeps the status pending, retries once after Retry-After (capped), and only
// then falls back to guest. A still-rate-limited retry rejects with REFRESH_RATE_LIMITED.
export const checkAuthThunk = createAsyncThunk(
  'auth/checkAuthThunk',
  async (_: void, { rejectWithValue }) => {
    try {
      return await authService.checkAuth();
    } catch (error) {
      const info = getAuthErrorInfo(error);
      if (info.status !== 429) {
        throw error;
      }
      const delay = Math.min(
        info.retryAfterSeconds ? info.retryAfterSeconds * 1000 : STARTUP_RETRY_DEFAULT_MS,
        STARTUP_RETRY_CAP_MS,
      );
      await new Promise<void>((resolve) => {
        setTimeout(resolve, delay);
      });
      try {
        return await authService.checkAuth();
      } catch (retryError) {
        if (getAuthErrorInfo(retryError).status === 429) {
          return rejectWithValue(REFRESH_RATE_LIMITED);
        }
        throw retryError;
      }
    }
  },
);
