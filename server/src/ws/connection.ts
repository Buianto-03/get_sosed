import type { IncomingMessage } from 'node:http';
import type WebSocket from 'ws';
import type { AuthUser } from '../types/auth';
import ChatService = require('../service/chatService');
import OwnUserService = require('../service/ownUserService');

interface ChatAction {
  type?: string;
  payload?: {
    receiverId?: unknown;
    text?: unknown;
    requestId?: unknown;
    limit?: unknown;
    beforeId?: unknown;
    afterId?: unknown;
  };
}

const HEARTBEAT_INTERVAL_MS = 30_000;
const RATE_LIMIT_WINDOW_MS = 10_000;
const RATE_LIMIT_MAX_MESSAGES = 20;
const FORCE_TERMINATE_DELAY_MS = 2_000;
// Application close code: the session was revoked (password change, reset or
// account deletion); the client must refresh before reconnecting.
const SESSION_REVOKED_CLOSE_CODE = 4001;
// How long and how many recent revocations are remembered (see revocations).
const REVOCATION_TTL_MS = 60_000;
const REVOCATION_MAX_ENTRIES = 1_000;

interface ChatConnection {
  ws: WebSocket;
  user: AuthUser;
  tokenVersion: number | null;
}

interface ChatConnectionsDeps {
  chatService: ChatService;
  ownUserService: Pick<OwnUserService, 'isEmailVerified'>;
}

const send = (socket: WebSocket, action: object) => {
  if (socket.readyState === 1) {
    socket.send(JSON.stringify(action));
  }
};

const closeSocket = (socket: WebSocket, code: number, reason: string) => {
  socket.close(code, reason);
  setTimeout(() => socket.terminate(), FORCE_TERMINATE_DELAY_MS).unref?.();
};

const isRevoked = (
  tokenVersion: number | null,
  revokedVersion: number | null,
) =>
  revokedVersion === null ||
  tokenVersion === null ||
  tokenVersion < revokedVersion;

const toPositiveId = (value: unknown) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
};

const parseAction = (raw: WebSocket.RawData) => {
  try {
    const action: unknown = JSON.parse(raw.toString());
    return typeof action === 'object' && action !== null
      ? (action as ChatAction)
      : null;
  } catch {
    return null;
  }
};

// Identifiers echoed in CHAT_ERROR before full validation (rate limit,
// unverified email) so the client can settle the pending request.
const getEcho = (action: ChatAction | null) => {
  const requestId = action?.payload?.requestId;
  return {
    ...(typeof requestId === 'string' && requestId.trim() ? { requestId } : {}),
    receiverId: toPositiveId(action?.payload?.receiverId),
  };
};

// Owns the registry of open chat sockets and the recent revocations. The
// composition root subscribes closeUserConnections to session revocations.
function createChatConnections({
  chatService,
  ownUserService,
}: ChatConnectionsDeps) {
  const connections = new Map<WebSocket, ChatConnection>();

  const broadcastOnline = () => {
    const payload = [...connections.values()].map(({ user }) => ({
      id: user.id,
      name: user.name,
    }));
    connections.forEach(({ ws }) => send(ws, { type: 'SET_USERS', payload }));
  };

  // Latest revocation per user, remembered briefly so a socket whose upgrade
  // check straddled the revocation is still closed in connect(). Only the window
  // of an in-flight upgrade matters, so entries expire and the map is bounded.
  const revocations = new Map<
    number,
    { tokenVersion: number | null; at: number }
  >();

  const pruneRevocations = (now: number) => {
    for (const [userId, { at }] of revocations) {
      if (now - at < REVOCATION_TTL_MS) {
        break;
      }
      revocations.delete(userId);
    }
    while (revocations.size > REVOCATION_MAX_ENTRIES) {
      revocations.delete(revocations.keys().next().value as number);
    }
  };

  const rememberRevocation = (userId: number, tokenVersion: number | null) => {
    const now = Date.now();
    const previous = revocations.get(userId);
    let latest = tokenVersion;
    if (previous && previous.tokenVersion === null) {
      latest = null;
    } else if (previous && tokenVersion !== null) {
      latest = Math.max(previous.tokenVersion as number, tokenVersion);
    }
    // Re-insert so the Map stays ordered by time of the latest update.
    revocations.delete(userId);
    revocations.set(userId, { tokenVersion: latest, at: now });
    pruneRevocations(now);
  };

  const isRevokedSession = (userId: number, tokenVersion: number | null) => {
    pruneRevocations(Date.now());
    const revocation = revocations.get(userId);
    return (
      revocation !== undefined &&
      isRevoked(tokenVersion, revocation.tokenVersion)
    );
  };

  // Ends a user's sockets opened with a session version older than
  // `tokenVersion`; null (deleted account) ends all of them.
  const closeUserConnections = (
    userId: number,
    tokenVersion: number | null,
  ) => {
    rememberRevocation(userId, tokenVersion);
    [...connections.values()].forEach((connection) => {
      if (
        connection.user.id === userId &&
        isRevoked(connection.tokenVersion, tokenVersion)
      ) {
        closeSocket(
          connection.ws,
          SESSION_REVOKED_CLOSE_CODE,
          'Session revoked',
        );
      }
    });
  };

  const connect = (
    socket: WebSocket,
    request: IncomingMessage,
    user: AuthUser,
    tokenVersion: number | null = null,
  ) => {
    // A revocation may have run while the upgrade was still being verified.
    if (isRevokedSession(user.id, tokenVersion)) {
      closeSocket(socket, SESSION_REVOKED_CLOSE_CODE, 'Session revoked');
      return;
    }
    // Multiple browser tabs for one user can stay connected independently.
    const key = socket;
    connections.set(key, { ws: socket, user, tokenVersion });
    broadcastOnline();

    let alive = true;
    socket.on('pong', () => {
      alive = true;
    });
    const heartbeat = setInterval(() => {
      if (!alive) {
        socket.terminate();
        return;
      }
      alive = false;
      socket.ping();
    }, HEARTBEAT_INTERVAL_MS);
    heartbeat.unref?.();

    let recentMessages: number[] = [];
    socket.on('message', async (raw) => {
      const action = parseAction(raw);
      // Only sent messages count toward the limit; history and initial loads do not.
      if (action?.type === 'ADD_MESSAGE') {
        const now = Date.now();
        recentMessages = recentMessages.filter(
          (time) => now - time < RATE_LIMIT_WINDOW_MS,
        );
        if (recentMessages.length >= RATE_LIMIT_MAX_MESSAGES) {
          send(socket, {
            type: 'CHAT_ERROR',
            code: 'TOO_MANY_REQUESTS',
            ...getEcho(action),
            payload: 'Слишком много запросов. Подождите немного.',
          });
          return;
        }
        recentMessages.push(now);
      }
      let receiverId = 0;
      let requestId: string | undefined;
      try {
        if (!action) {
          throw new Error('Invalid chat action');
        }
        const { type, payload } = action;
        if (type === 'GET_HISTORY_PAGE') {
          const requestedReceiverId = payload?.receiverId;
          const requestedId = payload?.requestId;
          if (
            typeof requestedReceiverId !== 'number' ||
            !Number.isSafeInteger(requestedReceiverId) ||
            requestedReceiverId <= 0
          ) {
            throw new Error('Invalid receiver');
          }
          receiverId = requestedReceiverId;
          if (typeof requestedId !== 'string' || !requestedId.trim()) {
            throw new Error('Invalid history page request ID');
          }
          requestId = requestedId;
          const { messages, hasMore, nextCursor } =
            await chatService.getHistoryPage(user.id, receiverId, {
              limit: payload?.limit,
              beforeId: payload?.beforeId,
              afterId: payload?.afterId,
            });
          send(socket, {
            type: 'HISTORY_PAGE',
            requestId,
            receiverId,
            payload: messages,
            hasMore,
            nextCursor,
          });
          return;
        }

        receiverId = Number(payload?.receiverId);

        if (type === 'INITIALIZE') {
          const messages = await chatService.getMessages(user.id, receiverId);
          send(socket, { type: 'SET_MESSAGES', receiverId, payload: messages });
        } else if (type === 'ADD_MESSAGE') {
          if (!(await ownUserService.isEmailVerified(user.id))) {
            send(socket, {
              type: 'CHAT_ERROR',
              code: 'EMAIL_NOT_VERIFIED',
              ...getEcho(action),
              payload: 'Подтвердите email, чтобы отправлять сообщения.',
            });
            return;
          }
          const message = await chatService.sendMessage(
            user.id,
            receiverId,
            payload!.text,
          );
          connections.forEach((connection) => {
            if ([user.id, receiverId].includes(connection.user.id)) {
              send(connection.ws, { type: 'ADD_MESSAGE', payload: message });
            }
          });
        }
      } catch (error) {
        console.error('Cannot process chat request:', error);
        send(socket, {
          type: 'CHAT_ERROR',
          ...(requestId === undefined ? {} : { requestId }),
          receiverId,
          payload: 'Не удалось выполнить запрос чата.',
        });
      }
    });
    const cleanup = () => {
      clearInterval(heartbeat);
      connections.delete(key);
      broadcastOnline();
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  };

  // Closes every open chat socket during graceful shutdown.
  const closeAll = () => {
    [...connections.values()].forEach(({ ws }) => {
      closeSocket(ws, 1001, 'Server shutting down');
    });
  };

  return { connect, closeAll, closeUserConnections };
}

export = createChatConnections;
