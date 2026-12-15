import type { AxiosInstance } from 'axios';
import axiosInstance from '@shared/api/client';
import type { AuthSchemaT } from '../model/authModel';
import { authSchema } from '../model/authModel';

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

class AccountService {
  constructor(private client: AxiosInstance) {}

  async changePassword(payload: ChangePasswordPayload): Promise<AuthSchemaT> {
    const response = await this.client.patch('/users/me/password', payload);
    return authSchema.parse(response.data);
  }

  async deleteAccount(password: string): Promise<void> {
    await this.client.delete('/users/me', { data: { password } });
  }
}

const accountService = new AccountService(axiosInstance);

export default accountService;
