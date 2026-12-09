import db = require('../../db/models');
import AppError = require('../utils/appError');

const { Like, User, UserProfile, Listing } = db;

class LikeService {
  constructor(
    private readonly like: typeof db.Like,
    private readonly user: typeof db.User,
    private readonly userProfile: typeof db.UserProfile,
    private readonly listing: typeof db.Listing,
  ) {}

  async getLikesByListingId(listingId: string | number) {
    return this.like.findAll({
      where: { listingId },
      include: {
        model: this.user,
        attributes: ['id', 'name'],
        include: [
          {
            model: this.userProfile,
            attributes: ['photo', 'about', 'age'],
          },
        ],
      },
    });
  }

  async postLike(listingId: string | number, userId: number) {
    const listing = await this.listing.findByPk(listingId, {
      attributes: ['id'],
    });
    if (!listing) {
      throw new AppError(404, 'LISTING_NOT_FOUND', 'Listing not found');
    }
    const [newLike, created] = await this.like.findOrCreate({
      where: {
        listingId,
        userId,
      },
    });
    const like = await this.like.findByPk(newLike.get().id, {
      attributes: ['id', 'userId', 'listingId'],
      include: {
        model: this.user,
        attributes: ['id', 'name'],
        include: [
          { model: this.userProfile, attributes: ['photo', 'about', 'age'] },
        ],
      },
    });
    return { like, created };
  }

  async deleteLike(listingId: string | number, userId: number) {
    const count = await this.like.destroy({ where: { listingId, userId } });
    return { listingId: Number(listingId), deleted: count > 0 };
  }
}

const likeService = new LikeService(Like, User, UserProfile, Listing);

export = likeService;
