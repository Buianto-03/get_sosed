import { describe, expect, it } from 'vitest';
import chatList, { chatSendFailed, openHistory } from './chatListSlice';
import { sendFailureMessages } from './chatListModel';
import { incomingMessageSchema } from './protocol';

const dialog = { ownerId: 1, receiverId: 2 };

describe('chat send failure codes', () => {
  it('keeps EMAIL_NOT_VERIFIED from CHAT_ERROR and maps it to a Russian message', () => {
    const parsed = incomingMessageSchema.parse({
      type: 'CHAT_ERROR',
      code: 'EMAIL_NOT_VERIFIED',
      receiverId: 2,
      payload: 'Email not verified',
    });
    expect(parsed.type === 'CHAT_ERROR' && parsed.code).toBe('EMAIL_NOT_VERIFIED');

    let state = chatList(undefined, openHistory(dialog));
    state = chatList(state, chatSendFailed({ ...dialog, code: 'EMAIL_NOT_VERIFIED' }));
    expect(state.history?.sendFailed).toBe(true);
    expect(state.history?.sendFailureCode).toBe('EMAIL_NOT_VERIFIED');
    expect(sendFailureMessages.EMAIL_NOT_VERIFIED).toContain('Подтвердите email');
  });
});
