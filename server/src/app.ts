import express = require('express');
import morgan = require('morgan');
import path = require('path');
import { createServer } from 'http';
import type { IncomingMessage, Server } from 'http';
import type { Duplex } from 'stream';
import type { WebSocketServer } from 'ws';
import cookieParser = require('cookie-parser');
import helmet = require('helmet');

import type { AppConfig } from './types/config';
import type createChatConnections = require('./ws/connection');
import csp = require('./configs/csp');
import accessLog = require('./utils/accessLog');

interface AppRouters {
  health: express.Router;
  listings: express.Router;
  users: express.Router;
  tokens: express.Router;
  auth: express.Router;
  likes: express.Router;
}

interface AppDeps {
  config: Pick<AppConfig, 'trustProxyHops' | 'isProduction'>;
  routers: AppRouters;
  upgrade: (request: IncomingMessage, socket: Duplex, head: Buffer) => unknown;
  wsServer: WebSocketServer;
  chatConnections: Pick<ReturnType<typeof createChatConnections>, 'connect'>;
}

const BODY_LIMIT = '100kb';

function createApp({
  config,
  routers,
  upgrade,
  wsServer,
  chatConnections,
}: AppDeps): Server {
  const app = express();
  const serverRoot = process.cwd();

  app.set('trust proxy', config.trustProxyHops);

  // helmet's CSP stays off for the JSON API, /images and /ws: it only matters for
  // HTML. The page CSP (with the Yandex Maps sources) comes from configs/csp and is
  // attached below to the dist handlers only; helmet's other headers still apply.
  app.use(helmet.default({ contentSecurityPolicy: false }));
  app.use(express.static(path.join(serverRoot, 'public')));
  app.use(
    express.urlencoded({
      extended: true,
      limit: BODY_LIMIT,
    }),
  );
  app.use(
    morgan(
      config.isProduction ? accessLog.combinedRedacted : accessLog.devRedacted,
    ),
  );
  app.use(express.json({ limit: BODY_LIMIT }));
  app.use(cookieParser());

  app.use('/api/health', routers.health);
  app.use('/api/listings', routers.listings);
  app.use('/api/users', routers.users);
  app.use('/api/tokens', routers.tokens);
  app.use('/api/auth', routers.auth);
  app.use('/api/likes', routers.likes);
  // Unknown infrastructure URLs must never receive the SPA document.
  app.use('/api', (req, res) =>
    res
      .status(404)
      .json({ code: 'API_ROUTE_NOT_FOUND', message: 'API route not found' }),
  );
  app.use('/images', (req, res) => res.sendStatus(404));
  app.use('/ws', (req, res) => res.sendStatus(426));

  app.use(
    express.static(path.join(serverRoot, 'dist'), {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          csp.setCspHeader(res);
        }
      },
    }),
  );
  // Pages opened from e-mail links carry a one-time token in the query string:
  // their subrequests must not leak it through the Referer header. helmet's
  // global Referrer-Policy is overwritten, not duplicated.
  const NO_REFERRER_PATHS = new Set(['/reset-password', '/verify-email']);
  const noReferrerForTokenPages = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    if (NO_REFERRER_PATHS.has(req.path)) {
      res.setHeader('Referrer-Policy', 'no-referrer');
    }
    next();
  };

  app.get('/*', noReferrerForTokenPages, csp.cspMiddleware, (req, res) => {
    res.sendFile(path.join(serverRoot, 'dist', 'index.html'));
  });

  // Final error handler: never leak stacks or internal messages.
  app.use(
    (
      error: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) {
        next(error);
        return;
      }
      const type = (error as { type?: unknown } | null)?.type;
      if (type === 'entity.too.large') {
        res
          .status(413)
          .json({ code: 'PAYLOAD_TOO_LARGE', message: 'Payload too large' });
        return;
      }
      if (type === 'entity.parse.failed') {
        res.status(400).json({ code: 'INVALID_JSON', message: 'Invalid JSON' });
        return;
      }
      console.error('Unhandled request error:', error);
      res
        .status(500)
        .json({ code: 'INTERNAL_ERROR', message: 'Internal server error' });
    },
  );

  const server = createServer(app);

  server.on('upgrade', upgrade);
  wsServer.on('connection', chatConnections.connect);

  return server;
}

export = createApp;
