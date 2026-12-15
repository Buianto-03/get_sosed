import express = require('express');
import morgan = require('morgan');
import path = require('path');
import { createServer } from 'http';
import cookieParser = require('cookie-parser');
import helmet = require('helmet');

import tokensRouter = require('./router/tokensRouter');
import authRouter = require('./router/authRouter');
import listingRouter = require('./router/listingRouter');
import userRouter = require('./router/userRouter');
import healthRouter = require('./router/healthRouter');
import upgradeCb = require('./ws/upgrade');
import wsServer = require('./ws/wsServer');
import connection = require('./ws/connection');
import likeRouter = require('./router/likeRouter');
import csp = require('./configs/csp');
import accessLog = require('./utils/accessLog');

const BODY_LIMIT = '100kb';

const app = express();
const serverRoot = process.cwd();

const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
app.set('trust proxy', Number.isInteger(trustProxyHops) ? trustProxyHops : 0);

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
    process.env.NODE_ENV === 'production'
      ? accessLog.combinedRedacted
      : accessLog.devRedacted,
  ),
);
app.use(express.json({ limit: BODY_LIMIT }));
app.use(cookieParser());

app.use('/api/health', healthRouter);
app.use('/api/listings', listingRouter);
app.use('/api/users', userRouter);
app.use('/api/tokens', tokensRouter);
app.use('/api/auth', authRouter);
app.use('/api/likes', likeRouter);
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

server.on('upgrade', upgradeCb);
wsServer.on('connection', connection);

export = server;
