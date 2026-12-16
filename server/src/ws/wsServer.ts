import { WebSocketServer } from 'ws';

function createWsServer() {
  return new WebSocketServer({
    clientTracking: false,
    noServer: true,
  });
}

export = createWsServer;
