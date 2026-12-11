import { afterEach, expect, it, vi } from 'vitest';
import { SessionRecovery, chatSocket } from './socket';

class FakeSocket {
  static OPEN = 1;

  static instances: FakeSocket[] = [];

  readyState = 1;

  onopen?: () => void;

  onclose?: (event?: { code: number }) => void;

  onmessage?: (event: { data: string }) => void;

  send = vi.fn<[string], void>();

  close = vi.fn();

  constructor() {
    FakeSocket.instances.push(this);
  }
}

afterEach(() => {
  chatSocket.disconnect();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeSocket.instances = [];
});
it('never forwards an old socket event to the listener of a new session', () => {
  vi.stubGlobal('WebSocket', FakeSocket);
  const first = vi.fn();
  const second = vi.fn();
  chatSocket.connect(first);
  const old = FakeSocket.instances[0];
  chatSocket.connect(second);
  const event = {
    data: JSON.stringify({
      type: 'ADD_MESSAGE',
      payload: { id: 1, senderId: 2, receiverId: 3, message: 'Текст' },
    }),
  };
  old.onmessage?.(event);
  expect(second).not.toHaveBeenCalled();
  FakeSocket.instances[1].onmessage?.(event);
  expect(second).toHaveBeenCalledTimes(1);
});
it('returns false when a transport write throws, so the composer can retain its text', () => {
  vi.stubGlobal('WebSocket', FakeSocket);
  chatSocket.connect(vi.fn());
  FakeSocket.instances[0].send.mockImplementationOnce(() => {
    throw new Error('socket closed');
  });
  expect(chatSocket.sendMessage(2, 'Текст')).toBe(false);
  expect(chatSocket.sendMessage(2, 'Текст')).toBe(true);
});

it('reconnects without replaying a history request and ignores the previous transport', () => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  const listener = vi.fn();
  const connection = vi.fn();
  chatSocket.connect(listener, connection);
  const first = FakeSocket.instances[0];
  first.onopen?.();
  const payload = { receiverId: 2, requestId: 'r1', limit: 50 };
  expect(chatSocket.requestHistoryPage(payload)).toBe(true);
  expect(JSON.parse(first.send.mock.calls[0][0])).toEqual({ type: 'GET_HISTORY_PAGE', payload });
  first.onclose?.();
  vi.advanceTimersByTime(1000);
  const reconnected = FakeSocket.instances[1];
  reconnected.onopen?.();
  expect(reconnected.send).not.toHaveBeenCalled();
  expect(connection.mock.calls).toEqual([[true], [false], [true]]);
  const page = {
    type: 'HISTORY_PAGE',
    receiverId: 2,
    requestId: 'r1',
    payload: [],
    hasMore: false,
    nextCursor: null,
  };
  first.onmessage?.({ data: JSON.stringify(page) });
  expect(listener).not.toHaveBeenCalled();
  reconnected.onmessage?.({ data: JSON.stringify(page) });
  expect(listener).toHaveBeenCalledWith(page);
  reconnected.onmessage?.({ data: JSON.stringify({ ...page, hasMore: 'yes' }) });
  expect(listener).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: 'CHAT_ERROR', requestId: 'r1', receiverId: 2 }),
  );
});

const flush = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

it('refreshes the session after close 4001, then reconnects', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  const recovery = vi.fn().mockResolvedValue(SessionRecovery.Ok);
  chatSocket.setSessionRecovery(recovery);
  chatSocket.connect(vi.fn());
  FakeSocket.instances[0].onopen?.();
  FakeSocket.instances[0].onclose?.({ code: 4001 });
  await vi.advanceTimersByTimeAsync(1000);
  expect(recovery).toHaveBeenCalledTimes(1);
  expect(FakeSocket.instances).toHaveLength(2);
  chatSocket.setSessionRecovery(null);
});

it('stops reconnecting when the refresh after 4001 is unauthorized', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  const recovery = vi.fn().mockResolvedValue(SessionRecovery.Unauthorized);
  chatSocket.setSessionRecovery(recovery);
  chatSocket.connect(vi.fn());
  FakeSocket.instances[0].onopen?.();
  FakeSocket.instances[0].onclose?.({ code: 4001 });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(recovery).toHaveBeenCalledTimes(1);
  expect(FakeSocket.instances).toHaveLength(1);
  chatSocket.setSessionRecovery(null);
});

it('refreshes once per failure streak and backs off while the refresh is unavailable', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  const recovery = vi
    .fn()
    .mockResolvedValueOnce(SessionRecovery.Unavailable)
    .mockResolvedValue(SessionRecovery.Ok);
  chatSocket.setSessionRecovery(recovery);
  chatSocket.connect(vi.fn());
  FakeSocket.instances[0].onclose?.({ code: 1006 });
  await vi.advanceTimersByTimeAsync(1000);
  expect(recovery).toHaveBeenCalledTimes(1);
  expect(FakeSocket.instances).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(2000);
  expect(recovery).toHaveBeenCalledTimes(2);
  expect(FakeSocket.instances).toHaveLength(2);
  // The fresh session did not help: the cause is the network or a proxy, so no more refreshes.
  FakeSocket.instances[1].onclose?.({ code: 1006 });
  await vi.advanceTimersByTimeAsync(4000);
  expect(recovery).toHaveBeenCalledTimes(2);
  expect(FakeSocket.instances).toHaveLength(3);
  await flush();
  chatSocket.setSessionRecovery(null);
});

it('caps the reconnect delay at 30 seconds without refreshing again', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  const recovery = vi.fn().mockResolvedValue(SessionRecovery.Ok);
  chatSocket.setSessionRecovery(recovery);
  chatSocket.connect(vi.fn());
  // Delays 1s, 2s, 4s, 8s, 16s, then 30s instead of 32s.
  await [1000, 2000, 4000, 8000, 16000].reduce(async (previous, delay) => {
    await previous;
    FakeSocket.instances[FakeSocket.instances.length - 1].onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(delay);
  }, Promise.resolve());
  const before = FakeSocket.instances.length;
  FakeSocket.instances[before - 1].onclose?.({ code: 1006 });
  await vi.advanceTimersByTimeAsync(29_999);
  expect(FakeSocket.instances).toHaveLength(before);
  await vi.advanceTimersByTimeAsync(1);
  expect(FakeSocket.instances).toHaveLength(before + 1);
  expect(recovery).toHaveBeenCalledTimes(1);
  chatSocket.setSessionRecovery(null);
});

it('allows one refresh again after a socket has opened', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  const recovery = vi.fn().mockResolvedValue(SessionRecovery.Ok);
  chatSocket.setSessionRecovery(recovery);
  chatSocket.connect(vi.fn());
  FakeSocket.instances[0].onclose?.({ code: 1006 });
  await vi.advanceTimersByTimeAsync(1000);
  expect(recovery).toHaveBeenCalledTimes(1);
  FakeSocket.instances[1].onopen?.();
  FakeSocket.instances[1].onclose?.({ code: 1006 });
  await vi.advanceTimersByTimeAsync(1000);
  FakeSocket.instances[2].onclose?.({ code: 1006 });
  await vi.advanceTimersByTimeAsync(2000);
  expect(recovery).toHaveBeenCalledTimes(2);
  expect(FakeSocket.instances).toHaveLength(4);
  chatSocket.setSessionRecovery(null);
});

it('does not refresh when an established connection drops normally', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  const recovery = vi.fn().mockResolvedValue(SessionRecovery.Ok);
  chatSocket.setSessionRecovery(recovery);
  chatSocket.connect(vi.fn());
  FakeSocket.instances[0].onopen?.();
  FakeSocket.instances[0].onclose?.({ code: 1006 });
  await vi.advanceTimersByTimeAsync(1000);
  expect(recovery).not.toHaveBeenCalled();
  expect(FakeSocket.instances).toHaveLength(2);
  chatSocket.setSessionRecovery(null);
});
