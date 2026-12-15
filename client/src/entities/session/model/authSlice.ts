import { createSlice } from '@reduxjs/toolkit';
import type { PayloadAction } from '@reduxjs/toolkit';
import {
  REFRESH_RATE_LIMITED,
  UserStatus,
  type AuthState,
  type AuthSchemaT,
  type BackendUserT,
  type UserT,
} from './authModel';
import { checkAuthThunk, refreshSessionThunk } from './authThunk';

function isSameData(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) {
    return false;
  }
  if (Array.isArray(left) !== Array.isArray(right)) {
    return false;
  }
  const leftEntries = Object.entries(left);
  const rightRecord = right as Record<string, unknown>;
  return (
    leftEntries.length === Object.keys(right).length &&
    leftEntries.every(
      ([key, value]) => key in rightRecord && isSameData(value, rightRecord[key]),
    )
  );
}

// A session refresh returns a fresh user object even when nothing changed. Keeping the
// stored one spares every subscriber of the user a re-render.
function setLoggedUser(state: AuthState, user: BackendUserT): void {
  const next: UserT = { ...user, status: UserStatus.Logged };
  if (!isSameData(state.user, next)) {
    state.user = next;
  }
}

const initialState: AuthState = {
  accessToken: '',
  user: { status: UserStatus.Pending },
};

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setSession: (state, action: PayloadAction<AuthSchemaT>) => {
      state.accessToken = action.payload.accessToken;
      state.rateLimited = false;
      setLoggedUser(state, action.payload.user);
    },
    updateUser: (state, action: PayloadAction<BackendUserT>) => {
      if (state.user.status === UserStatus.Logged && state.user.id === action.payload.id) {
        setLoggedUser(state, action.payload);
      }
    },
    setAccessToken: (state, action: PayloadAction<string>) => {
      state.accessToken = action.payload;
    },
    clearAuth: (state) => {
      state.accessToken = '';
      state.rateLimited = false;
      state.user = { status: UserStatus.Guest };
    },
  },
  extraReducers: (builder) => {
    builder.addCase(checkAuthThunk.fulfilled, (state, action) => {
      state.accessToken = action.payload.accessToken;
      state.rateLimited = false;
      setLoggedUser(state, action.payload.user);
    });
    builder.addCase(refreshSessionThunk.fulfilled, (state, action) => {
      state.accessToken = action.payload.accessToken;
      state.rateLimited = false;
      setLoggedUser(state, action.payload.user);
    });
    builder.addCase(checkAuthThunk.rejected, (state, action) => {
      state.user = { status: UserStatus.Guest };
      state.rateLimited = action.payload === REFRESH_RATE_LIMITED;
    });
  },
});

export const { setSession, setAccessToken, clearAuth, updateUser } = authSlice.actions;

export default authSlice.reducer;
