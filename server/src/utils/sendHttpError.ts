import type { Response } from 'express';
import AppError = require('./appError');

interface ErrorFallback {
  code: string;
  message: string;
  log: string;
}

// AppError 4xx is public and sent as is. Anything else is logged and answered
// with the route fallback, so internal messages never reach the client.
function sendHttpError(
  res: Response,
  error: unknown,
  fallback: ErrorFallback,
): void {
  if (res.headersSent) {
    console.error(fallback.log, error);
    return;
  }
  if (error instanceof AppError && error.status >= 400 && error.status < 500) {
    res
      .status(error.status)
      .json({ code: error.code, message: error.message });
    return;
  }
  console.error(fallback.log, error);
  const status =
    error instanceof AppError && error.status >= 500 && error.status < 600
      ? error.status
      : 500;
  res.status(status).json({ code: fallback.code, message: fallback.message });
}

export = sendHttpError;
