import type { IncomingMessage, ServerResponse } from 'node:http';
import morgan = require('morgan');

// One-time tokens from e-mail links (`?token=...`) must not reach access logs,
// neither in the request URL nor in the Referer of same-origin subrequests.
const TOKEN_PARAM = /([?&;]token=)[^&\s"]*/gi;

const redactTokens = (value: string | undefined) =>
  value === undefined ? value : value.replace(TOKEN_PARAM, '$1[REDACTED]');

const pad = (value: number) => String(value).padStart(2, '0');

const formatClfDate = (date: Date) => {
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return (
    `${pad(date.getUTCDate())}/${months[date.getUTCMonth()]}/` +
    `${date.getUTCFullYear()}:${pad(date.getUTCHours())}:` +
    `${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} +0000`
  );
};

type Tokens = morgan.TokenIndexer<IncomingMessage, ServerResponse>;

// Apache "combined" format with redacted URL and referrer.
const combinedRedacted = (
  tokens: Tokens,
  req: IncomingMessage,
  res: ServerResponse,
) => {
  const url = redactTokens(tokens.url(req, res));
  const referrer = redactTokens(tokens.referrer(req, res));
  return [
    tokens['remote-addr'](req, res) ?? '-',
    '-',
    tokens['remote-user'](req, res) ?? '-',
    `[${formatClfDate(new Date())}]`,
    `"${tokens.method(req, res)} ${url} HTTP/${tokens['http-version'](req, res)}"`,
    tokens.status(req, res) ?? '-',
    tokens.res(req, res, 'content-length') ?? '-',
    `"${referrer ?? '-'}"`,
    `"${tokens['user-agent'](req, res) ?? '-'}"`,
  ].join(' ');
};

// Same as the default 'dev' format, but with the token redacted from the URL.
const devRedacted = (
  tokens: Tokens,
  req: IncomingMessage,
  res: ServerResponse,
) =>
  `${tokens.method(req, res)} ${redactTokens(tokens.url(req, res))} ` +
  `${tokens.status(req, res) ?? '-'} ${tokens['response-time'](req, res) ?? '-'} ms`;

export = { redactTokens, combinedRedacted, devRedacted };
