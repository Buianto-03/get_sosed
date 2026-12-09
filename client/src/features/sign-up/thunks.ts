import { createAsyncThunk } from '@reduxjs/toolkit';
import authService from '@entities/session/api/authService';
import { getAuthErrorInfo, isTooManyRequests } from '@entities/session/api/authErrors';
import { setSession } from '@entities/session/model/authSlice';

const SIGN_UP_CODES = ['EMAIL_ALREADY_EXISTS', 'CONSENT_REQUIRED', 'INVALID_SIGNUP_DATA'];

export const signupThunk = createAsyncThunk('auth/signup', async (formData: FormData, { dispatch, rejectWithValue }) => {
  try {
    const session = await authService.submitSignUpForm(formData);
    dispatch(setSession(session));
    return session;
  } catch (error) {
    const info = getAuthErrorInfo(error);
    if (isTooManyRequests(info)) {
      return rejectWithValue('TOO_MANY_REQUESTS');
    }
    if (info.code && SIGN_UP_CODES.includes(info.code)) {
      return rejectWithValue(info.code);
    }
    throw error;
  }
});
