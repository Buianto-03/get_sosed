import type WebSocket from 'ws';

type Schedule = (callback: () => void, ms: number) => { unref?: () => void };

const FORCE_TERMINATE_DELAY_MS = 2_000;
// Application close code: the session was revoked (password change, reset or
// account deletion); the client must refresh before reconnecting.
const SESSION_REVOKED_CLOSE_CODE = 4001;
const SESSION_REVOKED_REASON = 'Session revoked';

const send = (socket: WebSocket, action: object) => {
  if (socket.readyState === 1) {
    socket.send(JSON.stringify(action));
  }
};

// Starts the close handshake and terminates the socket if the peer does not
// complete it in time.
const closeSocket = (
  socket: WebSocket,
  code: number,
  reason: string,
  schedule: Schedule = setTimeout,
) => {
  socket.close(code, reason);
  schedule(() => socket.terminate(), FORCE_TERMINATE_DELAY_MS).unref?.();
};

// Closes a socket whose session was revoked with the application close code.
const closeRevokedSocket = (socket: WebSocket, schedule?: Schedule) =>
  closeSocket(
    socket,
    SESSION_REVOKED_CLOSE_CODE,
    SESSION_REVOKED_REASON,
    schedule,
  );

export = { send, closeSocket, closeRevokedSocket };
