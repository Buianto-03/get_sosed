import { WS_URL } from '@shared/config/env';
import { historyPageEnvelope, incomingMessageSchema } from './protocol';
import type { HistoryPageRequest, IncomingMessage, OutgoingMessage } from './protocol';

type SocketListener = (message: IncomingMessage) => void;

export const SESSION_REVOKED_CLOSE_CODE = 4001;
const MAX_RETRY_DELAY_MS = 30_000;

export enum SessionRecovery {
  Ok = 'ok',
  Unauthorized = 'unauthorized',
  Unavailable = 'unavailable',
}

// Refreshes the session before a reconnect; injected by the app layer.
export type SessionRecoveryHandler = () => Promise<SessionRecovery>;

class ChatSocket {
  private socket: WebSocket | null = null;

  private listener: SocketListener | null = null;

  private retryTimer: number | null = null;

  private retries = 0;

  private onConnection: ((connected: boolean) => void) | null = null;

  private recovery: SessionRecoveryHandler | null = null;

  private generation = 0;

  // Set after a successful refresh in the current failure streak; reset when a socket opens.
  private recoveredInStreak = false;

  setSessionRecovery(handler: SessionRecoveryHandler | null): void {
    this.recovery = handler;
  }

  connect(listener: SocketListener, onConnection?: (connected: boolean) => void): void {
    this.disconnect();
    this.generation += 1;
    this.retries = 0;
    this.recoveredInStreak = false;
    this.listener = listener;
    this.onConnection = onConnection ?? null;
    this.open();
  }

  private nextDelay(): number {
    const delay = Math.min(1000 * 2 ** this.retries, MAX_RETRY_DELAY_MS);
    this.retries += 1;
    return delay;
  }

  private open(): void {
    if (!this.listener) {
      return;
    }
    const socket = new WebSocket(WS_URL);
    this.socket = socket;
    let opened = false;
    socket.onopen = () => {
      if (this.socket !== socket) {
        return;
      }
      opened = true;
      this.retries = 0;
      this.recoveredInStreak = false;
      this.onConnection?.(true);
    };
    socket.onmessage = (event: MessageEvent) => {
      if (this.socket !== socket) {
        return;
      }
      try {
        const data: unknown = JSON.parse(event.data as string);
        const parsed = incomingMessageSchema.safeParse(data);
        if (parsed.success) {
          this.listener?.(parsed.data);
        } else {
          const envelope = historyPageEnvelope.safeParse(data);
          if (envelope.success) {
            const { requestId, receiverId } = envelope.data;
            this.listener?.({
              type: 'CHAT_ERROR',
              requestId,
              receiverId,
              payload: 'Некорректная страница истории.',
            });
          }
        }
      } catch {
        // Ignore malformed server events and keep the connection alive.
      }
    };
    socket.onclose = (event?: CloseEvent) => {
      if (!this.listener || this.socket !== socket) {
        return;
      }
      this.socket = null;
      this.onConnection?.(false);
      const revoked = event?.code === SESSION_REVOKED_CLOSE_CODE;
      // A failed upgrade may mean an expired token, but only once per failure streak:
      // if a fresh session did not help, the cause is the network or a proxy.
      const needsRecovery = revoked || (!opened && !this.recoveredInStreak);
      const delay = this.nextDelay();
      this.retryTimer = window.setTimeout(() => {
        this.retryTimer = null;
        void this.reconnect(needsRecovery);
      }, delay);
    };
  }

  private async reconnect(needsRecovery: boolean): Promise<void> {
    if (!this.listener) {
      return;
    }
    if (needsRecovery && this.recovery) {
      const { generation } = this;
      const { listener } = this;
      let result = SessionRecovery.Unavailable;
      try {
        result = await this.recovery();
      } catch {
        result = SessionRecovery.Unavailable;
      }
      if (this.generation !== generation || this.listener !== listener || this.socket) {
        return;
      }
      if (result === SessionRecovery.Unauthorized) {
        // The session is gone: logging out disconnects the socket; never reconnect.
        this.disconnect();
        return;
      }
      if (result === SessionRecovery.Unavailable) {
        const delay = this.nextDelay();
        this.retryTimer = window.setTimeout(() => {
          this.retryTimer = null;
          void this.reconnect(true);
        }, delay);
        return;
      }
      this.recoveredInStreak = true;
    }
    this.open();
  }

  private send(action: OutgoingMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.socket.send(JSON.stringify(action));
      return true;
    } catch {
      return false;
    }
  }

  requestHistoryPage(payload: HistoryPageRequest): boolean {
    return this.send({ type: 'GET_HISTORY_PAGE', payload });
  }

  sendMessage(receiverId: number, text: string): boolean {
    return this.send({ type: 'ADD_MESSAGE', payload: { receiverId, text } });
  }

  disconnect(): void {
    this.listener = null;
    this.generation += 1;
    this.onConnection?.(false);
    this.onConnection = null;
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
    }
    this.retryTimer = null;
    const { socket } = this;
    this.socket = null;
    socket?.close();
  }
}

export const chatSocket = new ChatSocket();
