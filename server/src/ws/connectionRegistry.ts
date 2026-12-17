import type WebSocket from 'ws';
import type { AuthUser } from '../types/auth';
import socketUtils = require('./socketUtils');
import RevocationCache = require('./revocationCache');

const { send, closeSocket, closeRevokedSocket } = socketUtils;

interface ChatConnection {
  ws: WebSocket;
  user: AuthUser;
  tokenVersion: number | null;
}

// Open chat sockets keyed by socket, so several browser tabs of one user stay
// connected independently. Iteration follows connection order.
class ConnectionRegistry {
  private readonly connections = new Map<WebSocket, ChatConnection>();

  add(connection: ChatConnection) {
    this.connections.set(connection.ws, connection);
  }

  remove(socket: WebSocket) {
    this.connections.delete(socket);
  }

  broadcastOnline() {
    const payload = [...this.connections.values()].map(({ user }) => ({
      id: user.id,
      name: user.name,
    }));
    this.connections.forEach(({ ws }) =>
      send(ws, { type: 'SET_USERS', payload }),
    );
  }

  sendToUsers(userIds: number[], action: object) {
    this.connections.forEach((connection) => {
      if (userIds.includes(connection.user.id)) {
        send(connection.ws, action);
      }
    });
  }

  // Ends a user's sockets opened with a session version older than
  // `tokenVersion`; null (deleted account) ends all of them.
  closeRevoked(userId: number, tokenVersion: number | null) {
    [...this.connections.values()].forEach((connection) => {
      if (
        connection.user.id === userId &&
        RevocationCache.isRevoked(connection.tokenVersion, tokenVersion)
      ) {
        closeRevokedSocket(connection.ws);
      }
    });
  }

  closeAll(code: number, reason: string) {
    [...this.connections.values()].forEach(({ ws }) => {
      closeSocket(ws, code, reason);
    });
  }
}

export = ConnectionRegistry;
