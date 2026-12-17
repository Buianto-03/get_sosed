import type { IncomingMessage } from 'node:http';
import type WebSocket from 'ws';
import type { AuthUser } from '../types/auth';
import socketUtils = require('./socketUtils');
import RevocationCache = require('./revocationCache');
import ConnectionRegistry = require('./connectionRegistry');
import MessageRateLimiter = require('./messageRateLimiter');
import createChatActionHandlers = require('./chatActionHandlers');

const { send, closeRevokedSocket } = socketUtils;
const { parseAction, getEcho, selectHandler } = createChatActionHandlers;

const HEARTBEAT_INTERVAL_MS = 30_000;
const RATE_LIMIT_WINDOW_MS = 10_000;
const RATE_LIMIT_MAX_MESSAGES = 20;

type ChatConnectionsDeps = Omit<
  Parameters<typeof createChatActionHandlers>[0],
  'registry'
>;

// Owns the registry of open chat sockets and the recent revocations. The
// composition root subscribes closeUserConnections to session revocations.
function createChatConnections(deps: ChatConnectionsDeps) {
  const registry = new ConnectionRegistry();
  const revocations = new RevocationCache();
  const handlers = createChatActionHandlers({ ...deps, registry });

  // Remember first, so a connect() racing this revocation is closed too.
  const closeUserConnections = (
    userId: number,
    tokenVersion: number | null,
  ) => {
    revocations.remember(userId, tokenVersion);
    registry.closeRevoked(userId, tokenVersion);
  };

  const connect = (
    socket: WebSocket,
    request: IncomingMessage,
    user: AuthUser,
    tokenVersion: number | null = null,
  ) => {
    // A revocation may have run while the upgrade was still being verified.
    if (revocations.isRevokedSession(user.id, tokenVersion)) {
      closeRevokedSocket(socket);
      return;
    }
    registry.add({ ws: socket, user, tokenVersion });
    registry.broadcastOnline();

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

    const limiter = new MessageRateLimiter(
      RATE_LIMIT_WINDOW_MS,
      RATE_LIMIT_MAX_MESSAGES,
    );
    socket.on('message', async (raw) => {
      const action = parseAction(raw);
      // Only sent messages count toward the limit; history and initial loads do not.
      if (action?.type === 'ADD_MESSAGE' && !limiter.tryConsume()) {
        send(socket, {
          type: 'CHAT_ERROR',
          code: 'TOO_MANY_REQUESTS',
          ...getEcho(action.payload),
          payload: 'Слишком много запросов. Подождите немного.',
        });
        return;
      }
      const state: { receiverId: number; requestId?: string } = {
        receiverId: 0,
      };
      try {
        if (!action) {
          throw new Error('Invalid chat action');
        }
        const handler = selectHandler(handlers, action.type);
        if (handler) {
          await handler({ socket, user, state }, action.payload);
        }
      } catch (error) {
        console.error('Cannot process chat request:', error);
        const { receiverId, requestId } = state;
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
      registry.remove(socket);
      registry.broadcastOnline();
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  };

  // Closes every open chat socket during graceful shutdown.
  const closeAll = () => registry.closeAll(1001, 'Server shutting down');

  return { connect, closeAll, closeUserConnections };
}

export = createChatConnections;
