import type { NextFunction, Request, Response } from 'express';

// Single source of truth for the Content-Security-Policy of the app's HTML
// pages. client/nginx-security-headers.conf carries the same string and
// tests/csp.test.js fails if the two copies drift apart.
//
// To switch to enforcing mode set CSP_REPORT_ONLY to false AND change the
// header name in client/nginx-security-headers.conf (see
// docs/production-deploy.md).
const CSP_REPORT_ONLY = true;

const CSP_HEADER_NAME = CSP_REPORT_ONLY
  ? 'Content-Security-Policy-Report-Only'
  : 'Content-Security-Policy';

const SELF = "'self'";

// Hosts of the Yandex Maps JS API 2.1 and Geocoder used by the client
// (@pbe/react-yandex-maps loads api-maps.yandex.ru; geocode-address.ts calls
// geocode-maps.yandex.ru). Tiles and vector data come from *.maps.yandex.net.
const YANDEX_API = 'https://api-maps.yandex.ru';
const YANDEX_GEOCODER = 'https://geocode-maps.yandex.ru';
const YANDEX_SUGGEST = 'https://suggest-maps.yandex.ru';
const YANDEX_TILES = 'https://*.maps.yandex.net';
const YANDEX_STATIC = 'https://yastatic.net';
const YANDEX_MAIN = 'https://yandex.ru';

const CSP_DIRECTIVES: Readonly<Record<string, readonly string[]>> = {
  'default-src': [SELF],
  // Vite emits only external module scripts (no inline scripts), so no
  // 'unsafe-inline' / 'unsafe-eval'. Yandex loads its loader from api-maps and
  // modules from yastatic.net. NOTE: JS API 2.1 documentation lists
  // 'unsafe-eval' for some modules; it is deliberately left out and must be
  // verified in the browser before enforcing.
  'script-src': [SELF, YANDEX_API, YANDEX_STATIC, YANDEX_TILES],
  // 'unsafe-inline' is required: the Yandex Maps API injects <style> elements
  // and inline style attributes at runtime, and the client sets style="..."
  // (carousel, tooltip, skeleton). Scripts stay strict.
  'style-src': [SELF, "'unsafe-inline'", YANDEX_API, YANDEX_STATIC],
  // 'self' covers uploaded photos (/images) and /logo.png; data: and blob:
  // are used by map markers and canvas tiles; Yandex hosts serve map tiles,
  // icons and logos.
  'img-src': [
    SELF,
    'data:',
    'blob:',
    YANDEX_TILES,
    YANDEX_API,
    YANDEX_STATIC,
    YANDEX_MAIN,
  ],
  // 'self' covers /api and the same-origin WebSocket (/ws): CSP3 browsers
  // match ws:/wss: against 'self' on the same host (older Safari <15.4 do not;
  // add the explicit ws(s) origin if VITE_WS_URL points to another host).
  // Remaining hosts: Geocoder, JS API loader, suggest and tile/vector data,
  // yandex.ru for map statistics.
  'connect-src': [
    SELF,
    YANDEX_API,
    YANDEX_GEOCODER,
    YANDEX_SUGGEST,
    YANDEX_TILES,
    YANDEX_MAIN,
  ],
  // Self-hosted /fonts/Inter-Variable.woff2.
  'font-src': [SELF, 'data:'],
  // The Yandex Maps API may embed its own frames.
  'frame-src': [SELF, YANDEX_API, YANDEX_MAIN],
  // The Yandex Maps API runs web workers from blob: URLs.
  'worker-src': [SELF, 'blob:'],
  'object-src': ["'none'"],
  'base-uri': [SELF],
  'form-action': [SELF],
  // Ignored in Report-Only mode (X-Frame-Options covers it meanwhile).
  'frame-ancestors': [SELF],
};

function renderCsp(
  directives: Readonly<Record<string, readonly string[]>> = CSP_DIRECTIVES,
): string {
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');
}

const CSP_VALUE = renderCsp();

function setCspHeader(res: Pick<Response, 'setHeader'>): void {
  res.setHeader(CSP_HEADER_NAME, CSP_VALUE);
}

// Express middleware for the page-serving handlers only.
function cspMiddleware(req: Request, res: Response, next: NextFunction): void {
  setCspHeader(res);
  next();
}

export = {
  CSP_REPORT_ONLY,
  CSP_HEADER_NAME,
  CSP_DIRECTIVES,
  CSP_VALUE,
  renderCsp,
  setCspHeader,
  cspMiddleware,
};
