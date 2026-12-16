import type WebSocket from 'ws';
import type { AuthUser } from '../types/auth';
import ChatService = require('../service/chatService');
import OwnUserService = require('../service/ownUserService');
import ConnectionRegistry = require('./connectionRegistry');
import socketUtils = require('./socketUtils');

const { send } = socketUtils;

interface ChatAction {
  type?: unknown;
  payload?: {
    receiverId?: unknown;
    text?: unknown;
    requestId?: unknown;
    limit?: unknown;
    beforeId?: unknown;
    afterId?: unknown;
  };
}

type ChatPayload = ChatAction['payload'];

// Identifiers of the current request; the connection echoes them in the
// generic CHAT_ERROR when a handler fails.
interface ChatActionContext {
  socket: WebSocket;
  user: AuthUser;
  state: { receiverId: number; requestId?: string };
}

type ChatActionHandler = (
  ctx: ChatActionContext,
  payload: ChatPayload,
) => Promise<void>;

interface ChatActionHandlersDeps {
  chatService: ChatService;
  ownUserService: Pick<OwnUserService, 'isEmailVerified'>;
  registry: ConnectionRegistry;
}

const toPositiveId = (value: unknown) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
};

const parseAction = (raw: WebSocket.RawData) => {
  try {
    const action: unknown = JSON.parse((raw as Buffer).toString());
    return typeof action === 'object' && action !== null
      ? (action as ChatAction)
      : null;
  } catch {
    return null;
  }
};

// Identifiers echoed in CHAT_ERROR before full validation (rate limit,
// unverified email) so the client can settle the pending request.
const getEcho = (payload: ChatPayload) => {
  const requestId = payload?.requestId;
  return {
    ...(typeof requestId === 'string' && requestId.trim() ? { requestId } : {}),
    receiverId: toPositiveId(payload?.receiverId),
  };
};

function createChatActionHandlers({
  chatService,
  ownUserService,
  registry,
}: ChatActionHandlersDeps) {
  const handlers: Record<
    'GET_HISTORY_PAGE' | 'INITIALIZE' | 'ADD_MESSAGE',
    ChatActionHandler
  > = {
    GET_HISTORY_PAGE: async ({ socket, user, state }, payload) => {
      const requestedReceiverId = payload?.receiverId;
      const requestedId = payload?.requestId;
      if (
        typeof requestedReceiverId !== 'number' ||
        !Number.isSafeInteger(requestedReceiverId) ||
        requestedReceiverId <= 0
      ) {
        throw new Error('Invalid receiver');
      }
      state.receiverId = requestedReceiverId;
      if (typeof requestedId !== 'string' || !requestedId.trim()) {
        throw new Error('Invalid history page request ID');
      }
      state.requestId = requestedId;
      const { messages, hasMore, nextCursor } =
        await chatService.getHistoryPage(user.id, requestedReceiverId, {
          limit: payload?.limit,
          beforeId: payload?.beforeId,
          afterId: payload?.afterId,
        });
      send(socket, {
        type: 'HISTORY_PAGE',
        requestId: requestedId,
        receiverId: requestedReceiverId,
        payload: messages,
        hasMore,
        nextCursor,
      });
    },

    INITIALIZE: async ({ socket, user, state }, payload) => {
      const receiverId = Number(payload?.receiverId);
      state.receiverId = receiverId;
      const messages = await chatService.getMessages(user.id, receiverId);
      send(socket, { type: 'SET_MESSAGES', receiverId, payload: messages });
    },

    ADD_MESSAGE: async ({ socket, user, state }, payload) => {
      const receiverId = Number(payload?.receiverId);
      state.receiverId = receiverId;
      if (!(await ownUserService.isEmailVerified(user.id))) {
        send(socket, {
          type: 'CHAT_ERROR',
          code: 'EMAIL_NOT_VERIFIED',
          ...getEcho(payload),
          payload: 'Подтвердите email, чтобы отправлять сообщения.',
        });
        return;
      }
      const message = await chatService.sendMessage(
        user.id,
        receiverId,
        payload!.text,
      );
      registry.sendToUsers([user.id, receiverId], {
        type: 'ADD_MESSAGE',
        payload: message,
      });
    },
  };

  return handlers;
}

// Selects an own handler only, so `toString` or a non-string `type` that
// coerces to a handler name (such as `['ADD_MESSAGE']`) gets no response.
const selectHandler = (
  handlers: ReturnType<typeof createChatActionHandlers>,
  type: unknown,
): ChatActionHandler | undefined =>
  typeof type === 'string' && Object.hasOwn(handlers, type)
    ? handlers[type as keyof typeof handlers]
    : undefined;

export = Object.assign(createChatActionHandlers, {
  parseAction,
  getEcho,
  selectHandler,
});
