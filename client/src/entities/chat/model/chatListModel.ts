import type { z } from 'zod';
import { EMAIL_NOT_VERIFIED_CODE, emailNotVerifiedMessages } from '@shared/config/messages';
import type { HistoryPageRequest } from './protocol';
import { chatSchema, participantSchema, type ChatType } from './chat';

export const chatListSchema = chatSchema.extend({
  sender: participantSchema,
  receiver: participantSchema,
});
export const summarySchema = participantSchema;
export type ChatListType = z.infer<typeof chatListSchema>;
export type UserSummary = z.infer<typeof summarySchema>;
export enum ChatStatus {
  Idle = 'idle',
  Loading = 'loading',
  Ready = 'ready',
  Error = 'error',
}
export interface DialogAddress {
  ownerId: number;
  receiverId: number;
}

export interface DialogSendFailure extends DialogAddress {
  code?: string;
}

export const sendFailureMessages: Record<string, string> = {
  [EMAIL_NOT_VERIFIED_CODE]: emailNotVerifiedMessages.chat,
  TOO_MANY_REQUESTS: 'Слишком много сообщений. Подождите немного и повторите.',
};

export interface DialogHistory extends DialogAddress {
  messages: ChatType[];
  sendFailed: boolean;
  // Server error code of the last failed send, e.g. EMAIL_NOT_VERIFIED.
  sendFailureCode?: string;
  initialized: boolean;
  beforeCursor: number | null;
  // Keep the confirmed recovery boundary independent of concurrent live messages.
  afterCursor: number | null;
  pending: HistoryPageRequest | null;
  failed: HistoryPageRequest | null;
  lastPageId: string | null;
  lastOlderPageId: string | null;
}

export interface ChatListSlice {
  chatList: ChatListType[];
  online: { id: number; name: string }[];
  history: DialogHistory | null;
  status: ChatStatus;
  error: string | null;
  requestId: string | null;
  connected: boolean;
}
