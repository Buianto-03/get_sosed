import type { Transaction } from 'sequelize';
import { Op } from 'sequelize';
import crypto = require('crypto');
import fs = require('fs/promises');
import sharp = require('sharp');

import db = require('../../db/models');
import ListingService = require('./listingService');
import listingInput = require('../validation/listingInput');

const { invalid, parseListingInput } = listingInput;

type ListingValues = ReturnType<typeof parseListingInput>;

class PublishListingService {
  constructor(
    private readonly sequelize: typeof db.sequelize,
    private readonly listing: typeof db.Listing,
    private readonly location: typeof db.Location,
    private readonly tags: typeof db.Tags,
    private readonly listingTags: typeof db.ListingTags,
    private readonly listingPhoto: typeof db.ListingPhoto,
    private readonly listingService: ListingService,
  ) {}

  async preparePhotos(files: Express.Multer.File[] | undefined) {
    if (!Array.isArray(files) || files.length < 1 || files.length > 10) {
      throw invalid('Add 1–10 photos');
    }
    return this.convertPhotos(files);
  }

  async convertPhotos(files: Express.Multer.File[]) {
    const images = [];
    for (const file of files) {
      if (
        !['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype) ||
        file.size > 10 * 1024 * 1024
      ) {
        throw invalid('Invalid photo');
      }
      try {
        images.push(await sharp(file.buffer).webp().toBuffer());
      } catch {
        throw invalid('Cannot decode photo');
      }
    }
    return images;
  }

  async validateTagIds(tagIds: number[], transaction: Transaction) {
    const tags = await this.tags.findAll({
      where: { id: { [Op.in]: tagIds } },
      transaction,
    });
    if (tags.length !== tagIds.length) {
      throw invalid('Unknown tag ID');
    }
  }

  async createListingWithRelations(
    values: ListingValues,
    userId: number,
    transaction: Transaction,
  ) {
    const { city, address, district, metro, coordinates, tagIds, ...fields } =
      values;
    const listing = await this.listing.create(
      { ...fields, userId },
      { transaction },
    );
    await this.location.create(
      { city, address, district, metro, coordinates, listingId: listing.id },
      { transaction },
    );
    if (tagIds.length) {
      await this.listingTags.bulkCreate(
        tagIds.map((tagId) => ({ tagId, listingId: listing.id })),
        { transaction },
      );
    }
    return listing;
  }

  getPublishedListing(listingId: number, transaction: Transaction) {
    return this.listing.findByPk(listingId, {
      include: this.listingService.getReadIncludes(),
      transaction,
    });
  }

  getPhotoDirectory(listingId: number) {
    return `./public/images/listings/listing-${listingId}`;
  }

  createPhotoPaths(listingId: number) {
    const directory = this.getPhotoDirectory(listingId);
    const fileName = `${crypto.randomUUID()}.webp`;
    return {
      directory,
      filePath: `${directory}/${fileName}`,
      url: `/images/listings/listing-${listingId}/${fileName}`,
    };
  }

  // createdFiles receives every path before it is written, so a caller can
  // remove partial files when the transaction fails.
  async saveListingPhotos(
    listingId: number,
    images: Buffer[],
    directory: string,
    transaction: Transaction,
    createdFiles: string[] = [],
  ) {
    await fs.mkdir(directory, { recursive: true });
    for (const image of images) {
      const photo = this.createPhotoPaths(listingId);
      createdFiles.push(photo.filePath);
      await fs.writeFile(photo.filePath, image);
      await this.listingPhoto.create(
        { listingId, photo: photo.url },
        { transaction },
      );
    }
  }

  async removeCreatedPhotos(directory: string | undefined) {
    if (!directory) {
      return;
    }
    try {
      await fs.rm(directory, { recursive: true, force: true });
    } catch (error) {
      console.error('Cannot remove listing photos after rollback:', error);
    }
  }

  async publishListing(
    body: Record<string, unknown>,
    files: Express.Multer.File[] | undefined,
    userId: number,
  ) {
    const values = parseListingInput(body);
    const images = await this.preparePhotos(files);
    let directory: string | undefined;
    try {
      return await this.sequelize.transaction(async (transaction) => {
        await this.validateTagIds(values.tagIds, transaction);
        const listing = await this.createListingWithRelations(
          values,
          userId,
          transaction,
        );
        directory = this.getPhotoDirectory(listing.id);
        await this.saveListingPhotos(listing.id, images, directory, transaction);
        return this.getPublishedListing(listing.id, transaction);
      });
    } catch (error) {
      await this.removeCreatedPhotos(directory);
      throw error;
    }
  }
}

export = PublishListingService;
