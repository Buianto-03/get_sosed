import type { Transaction } from 'sequelize';

import db = require('../../db/models');
import listingInput = require('../validation/listingInput');
import PhotoStorage = require('./photoStorage');
import ImageProcessor = require('./imageProcessor');
import FileChangeSet = require('./fileChangeSet');

const { invalid } = listingInput;

class ListingPhotoService {
  constructor(
    private readonly listingPhoto: typeof db.ListingPhoto,
    private readonly photoStorage: PhotoStorage,
    private readonly imageProcessor: ImageProcessor,
  ) {}

  // Validates and converts uploads before any database or file change.
  async prepare(
    files: Express.Multer.File[] | undefined,
    { required }: { required: boolean },
  ) {
    const uploads = Array.isArray(files) ? files : [];
    if ((required && uploads.length < 1) || uploads.length > 10) {
      throw invalid('Add 1–10 photos');
    }
    const images = [];
    for (const file of uploads) {
      if (
        !['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype) ||
        file.size > 10 * 1024 * 1024
      ) {
        throw invalid('Invalid photo');
      }
      try {
        images.push(await this.imageProcessor.toWebp(file.buffer));
      } catch {
        throw invalid('Cannot decode photo');
      }
    }
    return images;
  }

  async saveAll(
    listingId: number,
    images: Buffer[],
    transaction: Transaction,
    files: FileChangeSet,
  ) {
    for (const image of images) {
      const { url } = await this.photoStorage.writeListingPhoto(
        listingId,
        image,
        (filePath) => files.trackCreated(filePath),
      );
      await this.listingPhoto.create(
        { listingId, photo: url },
        { transaction },
      );
    }
  }
}

export = ListingPhotoService;
