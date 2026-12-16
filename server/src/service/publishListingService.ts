import type { Transaction } from 'sequelize';
import { Op } from 'sequelize';

import db = require('../../db/models');
import ListingService = require('./listingService');
import ListingPhotoService = require('./listingPhotoService');
import PhotoStorage = require('./photoStorage');
import FileChangeSet = require('./fileChangeSet');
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
    private readonly listingPhotoService: ListingPhotoService,
    private readonly photoStorage: PhotoStorage,
    private readonly listingService: ListingService,
  ) {}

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
        await this.validateTagIds(values.tagIds, transaction);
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
        return this.getPublishedListing(listing.id, transaction);
      });
    } catch (error) {
      await changes.rollback();
      throw error;
    }
  }
}

export = PublishListingService;
