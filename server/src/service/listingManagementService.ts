import type { Transaction } from 'sequelize';
import fs = require('fs/promises');

import db = require('../../db/models');
import AppError = require('../utils/appError');
import publishListingServiceInstance = require('./publishListingService');
import ownUserServiceInstance = require('./ownUserService');

const { sequelize, Listing, Location, ListingTags, ListingPhoto, Like } = db;
const { User, Role } = db;

const STATUSES = ['active', 'archived'];

const invalid = (message: string) =>
  new AppError(400, 'INVALID_LISTING_DATA', message);
const forbidden = () => new AppError(403, 'FORBIDDEN', 'Access denied');
const notFound = () =>
  new AppError(404, 'LISTING_NOT_FOUND', 'Listing not found');

class ListingManagementService {
  constructor(
    private readonly sequelize: typeof db.sequelize,
    private readonly listing: typeof db.Listing,
    private readonly location: typeof db.Location,
    private readonly listingTags: typeof db.ListingTags,
    private readonly listingPhoto: typeof db.ListingPhoto,
    private readonly like: typeof db.Like,
    private readonly user: typeof db.User,
    private readonly role: typeof db.Role,
    private readonly publishListingService: typeof publishListingServiceInstance,
    private readonly ownUserService: Pick<
      typeof ownUserServiceInstance,
      'isEmailVerified'
    >,
    private readonly fileSystem: Pick<typeof fs, 'rm'>,
  ) {}

  // The role is always read from the database, never from the token.
  async isAdmin(userId: number, transaction?: Transaction) {
    const found = await this.user.findByPk(userId, {
      attributes: ['id'],
      include: [{ model: this.role, attributes: ['name'] }],
      transaction,
    });
    return found?.Role?.name === 'Admin';
  }

  parseRemovePhotoIds(value: unknown): number[] {
    if (value === undefined || value === null || value === '') {
      return [];
    }
    let ids: unknown = value;
    if (typeof value === 'string') {
      try {
        ids = JSON.parse(value);
      } catch {
        throw invalid('Invalid removePhotoIds');
      }
    }
    if (
      !Array.isArray(ids) ||
      !ids.every(
        (id: unknown): id is number =>
          typeof id === 'number' && Number.isSafeInteger(id) && id > 0,
      )
    ) {
      throw invalid('Invalid removePhotoIds');
    }
    return [...new Set(ids)];
  }

  async lockListing(listingId: number, transaction: Transaction) {
    const found = await this.listing.findByPk(listingId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!found) {
      throw notFound();
    }
    return found;
  }

  async removeFiles(paths: string[]) {
    for (const filePath of paths) {
      try {
        await this.fileSystem.rm(filePath, { force: true });
      } catch (error) {
        console.error('Cannot remove listing photo file:', error);
      }
    }
  }

  getPhotoFilePath(listingId: number, url: string | null) {
    const prefix = `/images/listings/listing-${listingId}/`;
    if (
      !url ||
      !url.startsWith(prefix) ||
      url.includes('..') ||
      url.slice(prefix.length).includes('/')
    ) {
      return null;
    }
    return `./public${url}`;
  }

  async updateListing(
    listingId: number,
    actorId: number,
    body: Record<string, unknown>,
    files: Express.Multer.File[] | undefined,
  ) {
    const existing = await this.listing.findByPk(listingId, {
      attributes: ['id', 'userId'],
    });
    if (!existing) {
      throw notFound();
    }
    if (existing.userId !== actorId) {
      throw forbidden();
    }

    const values = this.publishListingService.parseListing(body);
    const removeIds = this.parseRemovePhotoIds(body.removePhotoIds);
    const newFiles = Array.isArray(files) ? files : [];
    if (newFiles.length > 10) {
      throw invalid('Add 1–10 photos');
    }
    const images = await this.publishListingService.convertPhotos(newFiles);

    const createdFiles: string[] = [];
    const removedFiles: string[] = [];
    let result;
    try {
      result = await this.sequelize.transaction(async (transaction) => {
        const row = await this.lockListing(listingId, transaction);
        if (row.userId !== actorId) {
          throw forbidden();
        }
        await this.publishListingService.validateTagIds(
          values.tagIds,
          transaction,
        );
        const photos = await this.listingPhoto.findAll({
          where: { listingId },
          transaction,
        });
        const photoIds = new Set(photos.map(({ id }) => id));
        if (!removeIds.every((id) => photoIds.has(id))) {
          throw invalid('Unknown photo ID');
        }
        const total = photos.length - removeIds.length + images.length;
        if (total < 1 || total > 10) {
          throw invalid('Add 1–10 photos');
        }

        const { city, address, district, metro, coordinates, tagIds, ...rest } =
          values;
        await row.update(rest, { transaction });
        const locationValues = { city, address, district, metro, coordinates };
        const location = await this.location.findOne({
          where: { listingId },
          transaction,
        });
        if (location) {
          await location.update(locationValues, { transaction });
        } else {
          await this.location.create(
            { ...locationValues, listingId },
            { transaction },
          );
        }
        await this.listingTags.destroy({ where: { listingId }, transaction });
        if (tagIds.length) {
          await this.listingTags.bulkCreate(
            tagIds.map((tagId) => ({ tagId, listingId })),
            { transaction },
          );
        }

        if (removeIds.length) {
          await this.listingPhoto.destroy({
            where: { id: removeIds, listingId },
            transaction,
          });
          for (const photo of photos) {
            if (removeIds.includes(photo.id)) {
              const filePath = this.getPhotoFilePath(listingId, photo.photo);
              if (filePath) {
                removedFiles.push(filePath);
              }
            }
          }
        }
        if (images.length) {
          await this.publishListingService.saveListingPhotos(
            listingId,
            images,
            this.publishListingService.getPhotoDirectory(listingId),
            transaction,
            createdFiles,
          );
        }
        return this.publishListingService.getPublishedListing(
          listingId,
          transaction,
        );
      });
    } catch (error) {
      await this.removeFiles(createdFiles);
      throw error;
    }
    await this.removeFiles(removedFiles);
    return result;
  }

  async updateStatus(listingId: number, actorId: number, status: unknown) {
    if (typeof status !== 'string' || !STATUSES.includes(status)) {
      throw invalid('Invalid status');
    }
    const nextStatus = status as 'active' | 'archived';
    return this.sequelize.transaction(async (transaction) => {
      const row = await this.lockListing(listingId, transaction);
      const isOwner = row.userId === actorId;
      if (!isOwner && !(await this.isAdmin(actorId, transaction))) {
        throw forbidden();
      }
      if (
        isOwner &&
        nextStatus === 'active' &&
        !(await this.ownUserService.isEmailVerified(actorId))
      ) {
        throw new AppError(
          403,
          'EMAIL_NOT_VERIFIED',
          'Email is not verified',
        );
      }
      await row.update({ status: nextStatus }, { transaction });
      return { id: row.id, status: nextStatus };
    });
  }

  async deleteListing(listingId: number, actorId: number) {
    await this.sequelize.transaction(async (transaction) => {
      const row = await this.lockListing(listingId, transaction);
      if (
        row.userId !== actorId &&
        !(await this.isAdmin(actorId, transaction))
      ) {
        throw forbidden();
      }
      const where = { listingId };
      await this.like.destroy({ where, transaction });
      await this.listingTags.destroy({ where, transaction });
      await this.listingPhoto.destroy({ where, transaction });
      await this.location.destroy({ where, transaction });
      await row.destroy({ transaction });
    });
    try {
      await this.fileSystem.rm(this.publishListingService.getPhotoDirectory(listingId), {
        recursive: true,
        force: true,
      });
    } catch (error) {
      console.error('Cannot remove listing photos after delete:', error);
    }
  }
}

export = new ListingManagementService(
  sequelize,
  Listing,
  Location,
  ListingTags,
  ListingPhoto,
  Like,
  User,
  Role,
  publishListingServiceInstance,
  ownUserServiceInstance,
  fs,
);
