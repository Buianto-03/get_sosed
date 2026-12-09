import type { Request, Response } from 'express';
import type { AuthResponse } from '../types/auth';
import errorDetails = require('../utils/errorDetails');

import listingServiceInstance = require('../service/listingService');
import publishListingServiceInstance = require('../service/publishListingService');
import listingManagementServiceInstance = require('../service/listingManagementService');

const EXPECTED_MANAGEMENT_ERRORS = new Set([
  '400 INVALID_LISTING_DATA',
  '403 FORBIDDEN',
  '403 EMAIL_NOT_VERIFIED',
  '404 LISTING_NOT_FOUND',
]);

function parseListingId(value: unknown) {
  const id = Number(value);
  return typeof value === 'string' &&
    /^[1-9]\d*$/.test(value) &&
    Number.isSafeInteger(id) &&
    id <= 2 ** 31 - 1
    ? id
    : null;
}

class ListingController {
  constructor(
    private readonly listingService: typeof listingServiceInstance,
    private readonly publishListingService: typeof publishListingServiceInstance,
    private readonly listingManagementService: typeof listingManagementServiceInstance,
  ) {}

  private sendManagementError(
    res: Response,
    error: unknown,
    failure: { code: string; message: string; log: string },
  ) {
    const details = errorDetails(error);
    if (
      details.status !== undefined &&
      details.code !== undefined &&
      EXPECTED_MANAGEMENT_ERRORS.has(`${details.status} ${details.code}`)
    ) {
      return res
        .status(details.status)
        .json({ code: details.code, message: details.message });
    }
    console.error(failure.log, error);
    return res
      .status(500)
      .json({ code: failure.code, message: failure.message });
  }

  private listingNotFound(res: Response) {
    return res
      .status(404)
      .json({ code: 'LISTING_NOT_FOUND', message: 'Listing not found' });
  }

  updateListing = async (req: Request, res: AuthResponse) => {
    const listingId = parseListingId(req.params.listingId);
    if (listingId === null) {
      return this.listingNotFound(res);
    }
    try {
      const files = Array.isArray(req.files) ? req.files : undefined;
      return res
        .status(200)
        .json(
          await this.listingManagementService.updateListing(
            listingId,
            res.locals.user.id,
            req.body ?? {},
            files,
          ),
        );
    } catch (error) {
      return this.sendManagementError(res, error, {
        code: 'LISTING_UPDATE_FAILED',
        message: 'Cannot update listing',
        log: 'Cannot update listing:',
      });
    }
  };

  updateListingStatus = async (req: Request, res: AuthResponse) => {
    const listingId = parseListingId(req.params.listingId);
    if (listingId === null) {
      return this.listingNotFound(res);
    }
    try {
      return res
        .status(200)
        .json(
          await this.listingManagementService.updateStatus(
            listingId,
            res.locals.user.id,
            req.body?.status,
          ),
        );
    } catch (error) {
      return this.sendManagementError(res, error, {
        code: 'LISTING_STATUS_UPDATE_FAILED',
        message: 'Cannot update listing status',
        log: 'Cannot update listing status:',
      });
    }
  };

  deleteListing = async (req: Request, res: AuthResponse) => {
    const listingId = parseListingId(req.params.listingId);
    if (listingId === null) {
      return this.listingNotFound(res);
    }
    try {
      await this.listingManagementService.deleteListing(
        listingId,
        res.locals.user.id,
      );
      return res.status(204).end();
    } catch (error) {
      return this.sendManagementError(res, error, {
        code: 'LISTING_DELETE_FAILED',
        message: 'Cannot delete listing',
        log: 'Cannot delete listing:',
      });
    }
  };

  getListingById = async (req: Request, res: Response) => {
    try {
      const listingId = Number(req.params.listingId);
      if (!Number.isSafeInteger(listingId) || listingId <= 0) {
        return res.status(404).json({
          code: 'LISTING_NOT_FOUND',
          message: 'Listing not found',
        });
      }
      const listing = await this.listingService.getListingById(listingId);
      if (!listing) {
        return res.status(404).json({
          code: 'LISTING_NOT_FOUND',
          message: 'Listing not found',
        });
      }
      return res.status(200).json(listing);
    } catch (error) {
      return res.status(500).json({ message: 'server error' });
    }
  };

  getMine = async (req: Request, res: AuthResponse) => {
    try {
      return res.json(
        await this.listingService.getMine(res.locals.user.id, req.query),
      );
    } catch (error) {
      const details = errorDetails(error);
      if (details.status === 400 && details.code === 'INVALID_PAGINATION') {
        return res
          .status(400)
          .json({ code: details.code, message: details.message });
      }
      console.error('Cannot load own listings:', error);
      return res.status(500).json({
        code: 'OWN_LISTINGS_LOAD_FAILED',
        message: 'Cannot load own listings',
      });
    }
  };

  createListing = async (req: Request, res: AuthResponse) => {
    try {
      const files = Array.isArray(req.files) ? req.files : undefined;
      return res
        .status(201)
        .json(
          await this.publishListingService.publishListing(
            req.body,
            files,
            res.locals.user.id,
          ),
        );
    } catch (error) {
      const details = errorDetails(error);
      const isExpectedError =
        details.status === 400 && details.code === 'INVALID_LISTING_DATA';
      const status =
        isExpectedError ||
        (details.status !== undefined &&
          details.status >= 500 &&
          details.status < 600)
          ? (details.status ?? 500)
          : 500;
      if (!isExpectedError) {
        console.error('Cannot publish listing:', error);
      }
      return res.status(status).json({
        code: isExpectedError ? details.code : 'LISTING_PUBLISH_FAILED',
        message: isExpectedError ? details.message : 'Cannot publish listing',
      });
    }
  };

  getFilteredListingsPage = async (req: Request, res: Response) => {
    try {
      const page = await this.listingService.getFilteredListingsPage(
        req.body || {},
        req.query,
      );
      return res.status(200).json(page);
    } catch (error) {
      const details = errorDetails(error);
      if (details.status === 400 && details.code === 'INVALID_PAGINATION') {
        return res
          .status(400)
          .json({ code: details.code, message: details.message });
      }
      console.error('Cannot load filtered listings:', error);
      return res.status(500).json({
        code: 'FILTERED_LISTINGS_LOAD_FAILED',
        message: 'Cannot load filtered listings',
      });
    }
  };

  getFreshListings = async (req: Request, res: Response) => {
    try {
      const listings = await this.listingService.getFreshListings(req.query);
      return res.status(200).json(listings);
    } catch (error) {
      const details = errorDetails(error);
      if (details.status === 400 && details.code === 'INVALID_PAGINATION') {
        return res
          .status(400)
          .json({ code: details.code, message: details.message });
      }
      console.error('Cannot load fresh listings:', error);
      return res.status(500).json({
        code: 'FRESH_LISTINGS_LOAD_FAILED',
        message: 'Cannot load fresh listings',
      });
    }
  };

  getTagsBySearch = async (req: Request, res: Response) => {
    const query = req.query.query ?? '';
    if (typeof query !== 'string') {
      return res.status(400).json({ error: 'query must be a string' });
    }
    try {
      const tags = await this.listingService.getTagsLikeStr(query.trim());
      return res.status(200).json(tags);
    } catch (error) {
      return res.status(500).json({ error: 'Ошибка при поиске тегов' });
    }
  };

  likedListingsHandler = async (req: Request, res: AuthResponse) => {
    const { id } = res.locals.user;

    try {
      const likedListings = await this.listingService.likedListings(id);
      res.status(200).json(likedListings);
    } catch (error) {
      console.log(error);
      res
        .status(500)
        .json({ error: 'Ошибка при получении избранных объявлений' });
    }
  };

  getTopListingsByLikes = async (req: Request, res: Response) => {
    try {
      const topListings = await this.listingService.getTopListingsByLikes();
      res.status(200).json(topListings);
    } catch (error) {
      res.status(500).json({ error: 'Ошибка при получении топ-объявлений' });
    }
  };
}

const listingController = new ListingController(
  listingServiceInstance,
  publishListingServiceInstance,
  listingManagementServiceInstance,
);

export = listingController;
