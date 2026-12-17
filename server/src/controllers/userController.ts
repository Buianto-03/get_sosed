import type { AuthResponse } from '../types/auth';
import type { ApiRequest } from '../types/http';
import AppError = require('../utils/appError');
import asyncHandler = require('../utils/asyncHandler');
import ids = require('../validation/ids');

import UserService = require('../service/userService');
import ProfileService = require('../service/profileService');

const forbidden = () => new AppError(403, 'FORBIDDEN', 'Forbidden');
const userNotFound = () =>
  new AppError(404, 'USER_NOT_FOUND', 'User not found');

class UserController {
  constructor(
    private readonly userService: UserService,
    private readonly profileService: ProfileService,
  ) {}

  getReceiverUsers = asyncHandler(
    async (req: ApiRequest, res: AuthResponse) => {
      if (ids.parseResourceId(req.params.userId) !== res.locals.user.id) {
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
    async (req: ApiRequest, res: AuthResponse) => {
      const userId = ids.parseResourceId(req.params.userId);
      if (userId === null) {
        throw userNotFound();
      }
      const user = await this.userService.getSummary(userId);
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
    async (req: ApiRequest, res: AuthResponse) => {
      if (ids.parseResourceId(req.params.userId) !== res.locals.user.id) {
        throw forbidden();
      }
      res.json(
        await this.profileService.editProfile(
          res.locals.user.id,
          req.body ?? {},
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
