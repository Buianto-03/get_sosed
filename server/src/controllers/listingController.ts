import type { Request, Response } from 'express';
import type { AuthResponse } from '../types/auth';
import AppError = require('../utils/appError');
import asyncHandler = require('../utils/asyncHandler');

import ListingService = require('../service/listingService');
import PublishListingService = require('../service/publishListingService');
import ListingManagementService = require('../service/listingManagementService');

function parseListingId(value: unknown) {
  const id = Number(value);
  return typeof value === 'string' &&
    /^[1-9]\d*$/.test(value) &&
    Number.isSafeInteger(id) &&
    id <= 2 ** 31 - 1
    ? id
    : null;
}

const listingNotFound = () =>
  new AppError(404, 'LISTING_NOT_FOUND', 'Listing not found');

function requireListingId(value: unknown) {
  const listingId = parseListingId(value);
  if (listingId === null) {
    throw listingNotFound();
  }
  return listingId;
}

class ListingController {
  constructor(
    private readonly listingService: ListingService,
    private readonly publishListingService: PublishListingService,
    private readonly listingManagementService: ListingManagementService,
  ) {}

  updateListing = asyncHandler(
    async (req: Request, res: AuthResponse) => {
      const listingId = requireListingId(req.params.listingId);
      const files = Array.isArray(req.files) ? req.files : undefined;
      res
        .status(200)
        .json(
          await this.listingManagementService.updateListing(
            listingId,
            res.locals.user.id,
            req.body ?? {},
            files,
          ),
        );
    },
    {
      code: 'LISTING_UPDATE_FAILED',
      message: 'Cannot update listing',
      log: 'Cannot update listing:',
    },
  );

  updateListingStatus = asyncHandler(
    async (req: Request, res: AuthResponse) => {
      const listingId = requireListingId(req.params.listingId);
      res
        .status(200)
        .json(
          await this.listingManagementService.updateStatus(
            listingId,
            res.locals.user.id,
            req.body?.status,
          ),
        );
    },
    {
      code: 'LISTING_STATUS_UPDATE_FAILED',
      message: 'Cannot update listing status',
      log: 'Cannot update listing status:',
    },
  );

  deleteListing = asyncHandler(
    async (req: Request, res: AuthResponse) => {
      const listingId = requireListingId(req.params.listingId);
      await this.listingManagementService.deleteListing(
        listingId,
        res.locals.user.id,
      );
      res.status(204).end();
    },
    {
      code: 'LISTING_DELETE_FAILED',
      message: 'Cannot delete listing',
      log: 'Cannot delete listing:',
    },
  );

  getListingById = asyncHandler(
    async (req: Request, res: Response) => {
      const listingId = Number(req.params.listingId);
      if (!Number.isSafeInteger(listingId) || listingId <= 0) {
        throw listingNotFound();
      }
      const listing = await this.listingService.getListingById(listingId);
      if (!listing) {
        throw listingNotFound();
      }
      res.status(200).json(listing);
    },
    {
      code: 'LISTING_LOAD_FAILED',
      message: 'Cannot load listing',
      log: 'Cannot load listing:',
    },
  );

  getMine = asyncHandler(
    async (req: Request, res: AuthResponse) => {
      res.json(
        await this.listingService.getMine(res.locals.user.id, req.query),
      );
    },
    {
      code: 'OWN_LISTINGS_LOAD_FAILED',
      message: 'Cannot load own listings',
      log: 'Cannot load own listings:',
    },
  );

  createListing = asyncHandler(
    async (req: Request, res: AuthResponse) => {
      const files = Array.isArray(req.files) ? req.files : undefined;
      res
        .status(201)
        .json(
          await this.publishListingService.publishListing(
            req.body,
            files,
            res.locals.user.id,
          ),
        );
    },
    {
      code: 'LISTING_PUBLISH_FAILED',
      message: 'Cannot publish listing',
      log: 'Cannot publish listing:',
    },
  );

  getFilteredListingsPage = asyncHandler(
    async (req: Request, res: Response) => {
      const page = await this.listingService.getFilteredListingsPage(
        req.body || {},
        req.query,
      );
      res.status(200).json(page);
    },
    {
      code: 'FILTERED_LISTINGS_LOAD_FAILED',
      message: 'Cannot load filtered listings',
      log: 'Cannot load filtered listings:',
    },
  );

  getFreshListings = asyncHandler(
    async (req: Request, res: Response) => {
      const listings = await this.listingService.getFreshListings(req.query);
      res.status(200).json(listings);
    },
    {
      code: 'FRESH_LISTINGS_LOAD_FAILED',
      message: 'Cannot load fresh listings',
      log: 'Cannot load fresh listings:',
    },
  );

  getTagsBySearch = asyncHandler(
    async (req: Request, res: Response) => {
      const query = req.query.query ?? '';
      if (typeof query !== 'string') {
        throw new AppError(
          400,
          'INVALID_TAG_QUERY',
          'Query must be a string',
        );
      }
      const tags = await this.listingService.getTagsLikeStr(query.trim());
      res.status(200).json(tags);
    },
    {
      code: 'TAGS_SEARCH_FAILED',
      message: 'Cannot search tags',
      log: 'Cannot search tags:',
    },
  );

  likedListingsHandler = asyncHandler(
    async (req: Request, res: AuthResponse) => {
      const { id } = res.locals.user;
      const likedListings = await this.listingService.likedListings(id);
      res.status(200).json(likedListings);
    },
    {
      code: 'LIKED_LISTINGS_LOAD_FAILED',
      message: 'Cannot load liked listings',
      log: 'Cannot load liked listings:',
    },
  );

  getTopListingsByLikes = asyncHandler(
    async (req: Request, res: Response) => {
      const topListings = await this.listingService.getTopListingsByLikes();
      res.status(200).json(topListings);
    },
    {
      code: 'TOP_LISTINGS_LOAD_FAILED',
      message: 'Cannot load top listings',
      log: 'Cannot load top listings:',
    },
  );
}

export = ListingController;
