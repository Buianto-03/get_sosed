import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import axios from 'axios';
import App from '@app/App';
import { store } from '@app/store/store';
import { configureApiAuth, RefreshRateLimitedError } from '@shared/api/client';
import { API_URL } from '@shared/config/env';
import { authSchema } from '@entities/session/model/authModel';
import { clearAuth, setAccessToken } from '@entities/session/model/authSlice';
import '@shared/styles/foundations.scss';

configureApiAuth({
  getAccessToken: () => store.getState().auth.accessToken,
  refreshAccessToken: async () => {
    let response;
    try {
      response = await axios.get(`${API_URL}/tokens/refresh`);
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 429) {
        const retryAfter = Number(error.response.headers?.['retry-after']);
        throw new RefreshRateLimitedError(
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000,
        );
      }
      throw error;
    }
    const { accessToken } = authSchema.parse(response.data);
    store.dispatch(setAccessToken(accessToken));
    return accessToken;
  },
  onUnauthorized: () => store.dispatch(clearAuth()),
});

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <Provider store={store}>
    <App />
  </Provider>,
);
