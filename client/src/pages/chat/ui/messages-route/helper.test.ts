import { describe, expect, it } from 'vitest';
import type { ChatType } from '@entities/chat/model/chat';
import { toMessages } from './helper';

const message = (id: number, senderId: number): ChatType => ({
  id,
  senderId,
  receiverId: senderId === 1 ? 2 : 1,
  message: `Сообщение ${id}`,
});

describe('toMessages', () => {
  it('reuses the view of a message the store kept', () => {
    const first = message(1, 1);
    const before = toMessages([first], 1);
    const after = toMessages([first, message(2, 2)], 1);

    expect(after[0]).toBe(before[0]);
    expect(after[1]).toEqual({ id: '2', from: 'them', text: 'Сообщение 2' });
  });

  it('builds a new view when the owner changes', () => {
    const shared = message(3, 1);
    const mine = toMessages([shared], 1)[0];
    const theirs = toMessages([shared], 2)[0];

    expect(mine.from).toBe('me');
    expect(theirs.from).toBe('them');
    expect(toMessages([shared], 1)[0]).not.toBe(theirs);
  });
});
