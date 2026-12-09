import type { AxiosInstance } from 'axios';
import axiosInstance from '@shared/api/client';
import type { AuthSchemaT, LoginForm, ResetPasswordPayload } from '../model/authModel';
import { authSchema } from '../model/authModel';
import { getAuthErrorInfo } from './authErrors';

class AuthService {
  constructor(private client: AxiosInstance) {}

  async submitLoginForm(formData: LoginForm): Promise<AuthSchemaT> {
    try {
      const res = await this.client.post('/auth/login', formData);

      return authSchema.parse(res.data);
    } catch (error) {
      if (getAuthErrorInfo(error).status === 429) {
        return Promise.reject(error);
      }
      return Promise.reject(new Error('Login error'));
    }
  }

  async submitSignUpForm(formData: FormData): Promise<AuthSchemaT> {
    const response = await this.client.post('/auth/signup', formData);
    return authSchema.parse(response.data);
  }

  async checkAuth(): Promise<AuthSchemaT> {
    try {
      const res = await this.client.get('/tokens/refresh');

      return authSchema.parse(res.data);
    } catch (error) {
      const { status } = getAuthErrorInfo(error);
      if (status === 429 || status === 401) {
        return Promise.reject(error);
      }
      return Promise.reject(new Error('Check auth error'));
    }
  }

  async verifyEmail(token: string): Promise<void> {
    await this.client.post('/auth/email/verify', { token });
  }

  async resendVerification(): Promise<void> {
    await this.client.post('/auth/email/resend');
  }

  async requestPasswordReset(email: string): Promise<void> {
    await this.client.post('/auth/password/forgot', { email });
  }

  async resetPassword(payload: ResetPasswordPayload): Promise<void> {
    await this.client.post('/auth/password/reset', payload);
  }

  async logout(): Promise<void> {
    await this.client.get('/auth/logout');
  }
}

const authService = new AuthService(axiosInstance);

export default authService;
