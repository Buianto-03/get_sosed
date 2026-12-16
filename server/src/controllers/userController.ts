import type { Request } from 'express';
import type { AuthResponse } from '../types/auth';
import AppError = require('../utils/appError');
import asyncHandler = require('../utils/asyncHandler');

import UserService = require('../service/userService');
import ProfileService = require('../service/profileService');

const isValidId = (value: unknown) =>
  /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value));

const forbidden = () => new AppError(403, 'FORBIDDEN', 'Forbidden');
const userNotFound = () =>
  new AppError(404, 'USER_NOT_FOUND', 'User not found');

class UserController {
  constructor(
    private readonly userService: UserService,
    private readonly profileService: ProfileService,
  ) {}

  getReceiverUsers = asyncHandler(
    async (req: Request, res: AuthResponse) => {
      if (
        !isValidId(req.params.userId) ||
        Number(req.params.userId) !== res.locals.user.id
      ) {
        throw forbidden();
      }
      res.json(await this.userService.getReceiverUsers(res.locals.user.id));
    },
    {
      code: 'CONVERSATIONS_LOAD_FAILED',
      message: 'Cannot load conversations',
      log: 'Cannot load conversations:',
    },
  );

  getSummary = asyncHandler(
    async (req: Request, res: AuthResponse) => {
      if (!isValidId(req.params.userId)) {
        throw userNotFound();
      }
      const user = await this.userService.getSummary(Number(req.params.userId));
      if (!user) {
        throw userNotFound();
      }
      res.json(user);
    },
    {
      code: 'USER_LOAD_FAILED',
      message: 'Cannot load user',
      log: 'Cannot load user:',
    },
  );

  patchUser = asyncHandler(
    async (req: Request, res: AuthResponse) => {
      if (
        !isValidId(req.params.userId) ||
        Number(req.params.userId) !== res.locals.user.id
      ) {
        throw forbidden();
      }
      res.json(
        await this.profileService.editProfile(
          res.locals.user.id,
          req.body,
          req.file,
        ),
      );
    },
    {
      code: 'PROFILE_UPDATE_FAILED',
      message: 'Cannot update profile',
      log: 'Cannot update profile:',
    },
  );
}

export = UserController;
