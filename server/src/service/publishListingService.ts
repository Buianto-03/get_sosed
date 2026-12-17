import type { Transaction } from 'sequelize';

import db = require('../../db/models');
import ListingRepository = require('../repositories/listingRepository');
import ListingPhotoService = require('./listingPhotoService');
import PhotoStorage = require('./photoStorage');
import FileChangeSet = require('./fileChangeSet');
import listingInput = require('../validation/listingInput');

const { invalid, parseListingInput } = listingInput;

type ListingValues = ReturnType<typeof parseListingInput>;

class PublishListingService {
  constructor(
    private readonly sequelize: typeof db.sequelize,
    private readonly listingRepository: ListingRepository,
    private readonly location: typeof db.Location,
    private readonly listingTags: typeof db.ListingTags,
    private readonly listingPhotoService: ListingPhotoService,
    private readonly photoStorage: PhotoStorage,
  ) {}

  async createListingWithRelations(
    values: ListingValues,
    userId: number,
    transaction: Transaction,
  ) {
    const { city, address, district, metro, coordinates, tagIds, ...fields } =
      values;
    const listing = await this.listingRepository.create(
      { ...fields, userId },
      transaction,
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

  async publishListing(
    body: Record<string, unknown>,
    files: Express.Multer.File[] | undefined,
    userId: number,
  ) {
    const values = parseListingInput(body);
    const images = await this.listingPhotoService.prepare(files, {
      required: true,
    });
    const changes = new FileChangeSet(this.photoStorage, {
      rollback: 'Cannot remove listing photos after rollback:',
    });
    try {
      return await this.sequelize.transaction(async (transaction) => {
        const tagCount = await this.listingRepository.countExistingTags(
          values.tagIds,
          transaction,
        );
        if (tagCount !== values.tagIds.length) {
          throw invalid('Unknown tag ID');
        }
        const listing = await this.createListingWithRelations(
          values,
          userId,
          transaction,
        );
        changes.trackCreated(
          this.photoStorage.listingDirectory(listing.id),
          true,
        );
        await this.listingPhotoService.saveAll(
          listing.id,
          images,
          transaction,
          changes,
        );
        return this.listingRepository.findReadById(listing.id, transaction);
      });
    } catch (error) {
      await changes.rollback();
      throw error;
    }
  }
}

export = PublishListingService;
