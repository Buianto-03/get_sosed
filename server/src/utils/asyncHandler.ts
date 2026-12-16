import type { Request, Response } from 'express';
import sendHttpError = require('./sendHttpError');

interface ErrorFallback {
  code: string;
  message: string;
  log: string;
}

function asyncHandler<Res extends Response>(
  handler: (req: Request, res: Res) => unknown,
  fallback: ErrorFallback,
) {
  return async (req: Request, res: Res): Promise<void> => {
    try {
      await handler(req, res);
    } catch (error) {
      sendHttpError(res, error, fallback);
    }
  };
}

export = asyncHandler;
