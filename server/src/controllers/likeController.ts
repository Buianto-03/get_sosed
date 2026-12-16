import type { Request, Response } from 'express';
import type { AuthResponse } from '../types/auth';
import asyncHandler = require('../utils/asyncHandler');

import LikeService = require('../service/likeService');

class LikeController {
  constructor(private readonly service: LikeService) {}

  getLikes = asyncHandler(
    async (req: Request, res: Response) => {
      const { listingId } = req.params;
      const likes = await this.service.getLikesByListingId(listingId);
      res.status(200).json(likes);
    },
    {
      code: 'LIKES_LOAD_FAILED',
      message: 'Cannot load likes',
      log: 'Cannot load likes:',
    },
  );

  setLike = asyncHandler(
    async (req: Request, res: AuthResponse) => {
      const { listingId } = req.params;
      const userId = res.locals.user.id;
      const { like, created } = await this.service.postLike(listingId, userId);
      res.status(created ? 201 : 200).json(like);
    },
    {
      code: 'LIKE_CREATE_FAILED',
      message: 'Cannot like listing',
      log: 'Cannot like listing:',
    },
  );

  deleteLike = asyncHandler(
    async (req: Request, res: AuthResponse) => {
      const { listingId } = req.params;
      const userId = res.locals.user.id;
      const like = await this.service.deleteLike(listingId, userId);
      res.status(200).json(like);
    },
    {
      code: 'LIKE_DELETE_FAILED',
      message: 'Cannot remove like',
      log: 'Cannot remove like:',
    },
  );
}

export = LikeController;
