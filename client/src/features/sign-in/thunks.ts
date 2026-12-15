import { createAsyncThunk } from '@reduxjs/toolkit';
import authService from '@entities/session/api/authService';
import { getAuthErrorInfo, isTooManyRequests } from '@entities/session/api/authErrors';
import { setSession } from '@entities/session/model/authSlice';
import type { LoginForm } from '@entities/session/model/authModel';

export const signinThunk = createAsyncThunk('auth/signin', async (formData: LoginForm, { dispatch, rejectWithValue }) => {
  try {
    const session = await authService.submitLoginForm(formData);
    dispatch(setSession(session));
    return session;
  } catch (error) {
    if (isTooManyRequests(getAuthErrorInfo(error))) {
      return rejectWithValue('TOO_MANY_REQUESTS');
    }
    throw error;
  }
});
