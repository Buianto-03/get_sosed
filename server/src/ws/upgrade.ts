import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import cookie = require('cookie');
import cookieParser = require('cookie-parser');
import type { WebSocketServer } from 'ws';
import jwt = require('jsonwebtoken');
import getTokenUser = require('../utils/getTokenUser');
import SessionService = require('../service/sessionService');

interface UpgradeHandlerDeps {
  wsServer: WebSocketServer;
  sessionService: Pick<SessionService, 'isSessionCurrent'>;
  refreshTokenSecret: string;
  publicUrl: string | undefined;
}

const statusLines: Record<number, string> = {
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  500: 'Internal Server Error',
};

const onSocketError = (error: Error) => {
  console.log('Socket error:', error.message);
};

const rejectUpgrade = (socket: Duplex, status: number) => {
  if (!socket.destroyed) {
    socket.write(`HTTP/1.1 ${status} ${statusLines[status]}\r\n\r\n`);
  }
  socket.destroy();
};

function createUpgradeHandler(deps: UpgradeHandlerDeps) {
  let hasWarnedMissingPublicUrl = false;
  let hasWarnedInvalidPublicUrl = false;

  // The browser always sends Origin on WebSocket requests, so a cross-site page
  // cannot reuse the refresh cookie. Without PUBLIC_URL (local development) any
  // origin is accepted; production refuses to start without it.
  const isAllowedOrigin = (origin: string | undefined) => {
    const publicUrl = deps.publicUrl?.trim();
    if (!publicUrl) {
      if (!hasWarnedMissingPublicUrl) {
        hasWarnedMissingPublicUrl = true;
        console.log('PUBLIC_URL is not set: WebSocket Origin is not checked');
      }
      return true;
    }
    let allowedOrigin: string;
    try {
      allowedOrigin = new URL(publicUrl).origin;
    } catch {
      if (!hasWarnedInvalidPublicUrl) {
        hasWarnedInvalidPublicUrl = true;
        console.error(
          'PUBLIC_URL is not a valid URL: WebSocket upgrades are refused',
        );
      }
      return false;
    }
    return origin === allowedOrigin;
  };

  const readRefreshSession = (request: IncomingMessage) => {
    const rawToken = cookie.parse(request.headers.cookie ?? '').refreshToken;
    const jsonToken: unknown = cookieParser.JSONCookie(rawToken);
    const refreshToken: unknown = jsonToken || rawToken;
    if (typeof refreshToken !== 'string') {
      throw new Error('Invalid refresh token');
    }
    const payload = jwt.verify(refreshToken, deps.refreshTokenSecret);
    return {
      user: getTokenUser(payload),
      tokenVersion: getTokenUser.getTokenVersion(payload),
    };
  };

  // Resolves after the socket is upgraded or rejected; never rejects, so the
  // HTTP server's `upgrade` listener cannot produce an unhandled rejection.
  return async (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (request.url?.split('?')[0] !== '/ws') {
      rejectUpgrade(socket, 404);
      return;
    }
    socket.on('error', onSocketError);

    if (!isAllowedOrigin(request.headers.origin)) {
      rejectUpgrade(socket, 403);
      return;
    }

    let session: ReturnType<typeof readRefreshSession>;
    try {
      session = readRefreshSession(request);
    } catch {
      rejectUpgrade(socket, 401);
      return;
    }

    try {
      const isCurrent = await deps.sessionService.isSessionCurrent(
        session.user.id,
        session.tokenVersion,
      );
      if (!isCurrent) {
        rejectUpgrade(socket, 401);
        return;
      }
    } catch (error) {
      console.error('Cannot check WebSocket session:', error);
      rejectUpgrade(socket, 500);
      return;
    }

    // The client may have gone away while the session was being checked.
    if (socket.destroyed) {
      return;
    }
    socket.removeListener('error', onSocketError);
    try {
      deps.wsServer.handleUpgrade(request, socket, head, (ws) => {
        deps.wsServer.emit(
          'connection',
          ws,
          request,
          session.user,
          session.tokenVersion,
        );
      });
    } catch (error) {
      console.error('Cannot upgrade WebSocket connection:', error);
      socket.destroy();
    }
  };
}

export = createUpgradeHandler;
