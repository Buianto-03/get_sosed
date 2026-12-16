import Sequelize = require('sequelize');
import type {
  Attributes,
  CreationAttributes,
  IncludeOptions,
  Transaction,
  WhereAttributeHash,
  WhereOptions,
} from 'sequelize';
import db = require('../../db/models');

const { Op } = Sequelize;

type ListingAttributes = Attributes<InstanceType<typeof db.Listing>>;
type LocationAttributes = Attributes<InstanceType<typeof db.Location>>;

// Listing queries. Validation, pagination parsing and response shapes belong
// to the services.
class ListingRepository {
  constructor(
    private readonly listing: typeof db.Listing,
    private readonly location: typeof db.Location,
    private readonly tags: typeof db.Tags,
    private readonly user: typeof db.User,
    private readonly like: typeof db.Like,
    private readonly listingPhoto: typeof db.ListingPhoto,
  ) {}

  readIncludes(
    locationWhere?: WhereOptions<LocationAttributes>,
  ): IncludeOptions[] {
    return [
      { model: this.user, as: 'user', attributes: ['id', 'name'] },
      {
        model: this.location,
        as: 'location',
        ...(locationWhere ? { where: locationWhere } : {}),
      },
      {
        model: this.listingPhoto,
        as: 'photos',
        separate: true,
        order: [['id', 'ASC']],
      },
      {
        model: this.tags,
        as: 'tags',
        attributes: ['id', 'name'],
        through: { attributes: [] },
        required: false,
      },
    ];
  }

  create(
    values: CreationAttributes<InstanceType<typeof db.Listing>>,
    transaction: Transaction,
  ) {
    return this.listing.create(values, { transaction });
  }

  // Unlocked read of the owner, for checks before a transaction starts.
  findOwnerById(id: number) {
    return this.listing.findByPk(id, { attributes: ['id', 'userId'] });
  }

  findReadById(id: number, transaction?: Transaction) {
    return this.listing.findByPk(id, {
      include: this.readIncludes(),
      ...(transaction ? { transaction } : {}),
    });
  }

  countByOwner(userId: number) {
    return this.listing.count({ where: { userId } });
  }

  // Keyset page of the owner's listings. Returns up to pageSize + 1 rows, so
  // the caller can tell whether there is a next page.
  findOwnPage(
    userId: number,
    position: { c: string; i: number } | null,
    pageSize: number,
  ) {
    const createdAt = Sequelize.fn(
      'date_trunc',
      'milliseconds',
      Sequelize.col('Listing.createdAt'),
    );
    const where: WhereOptions<ListingAttributes> = position
      ? {
          [Op.and]: [
            { userId },
            {
              [Op.or]: [
                Sequelize.where(createdAt, Op.lt, position.c),
                {
                  [Op.and]: [
                    Sequelize.where(createdAt, Op.eq, position.c),
                    { id: { [Op.lt]: position.i } },
                  ],
                },
              ],
            },
          ],
        }
      : { userId };
    return this.listing.findAll({
      where,
      limit: pageSize + 1,
      order: [
        [
          Sequelize.fn(
            'date_trunc',
            'milliseconds',
            Sequelize.col('Listing.createdAt'),
          ),
          'DESC',
        ],
        ['id', 'DESC'],
      ],
      include: this.readIncludes(),
    });
  }

  findFilteredPage({
    where,
    locationWhere,
    offset,
    limit,
  }: {
    where: WhereAttributeHash<ListingAttributes>;
    locationWhere: WhereAttributeHash<LocationAttributes>;
    offset: number;
    limit: number;
  }) {
    const hasLocation = Object.keys(locationWhere).length > 0;
    const include = this.readIncludes(hasLocation ? locationWhere : undefined);
    if (hasLocation) {
      const locationInclude = include.find(({ as }) => as === 'location');
      if (locationInclude) {
        locationInclude.duplicating = true;
      }
    }
    return this.listing.findAndCountAll({
      where,
      limit,
      offset,
      distinct: true,
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      include,
    });
  }

  findFresh(limit: number) {
    return this.listing.findAll({
      where: { status: 'active' },
      limit,
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      include: this.readIncludes(),
    });
  }

  findTopByLikes(limit: number) {
    return this.listing.findAll({
      where: { status: 'active' },
      attributes: [
        'id',
        'title',
        'body',
        'price',
        'floor',
        'square',
        'rooms',
        'userId',
        'status',
        'createdAt',
        'updatedAt',
        [
          Sequelize.literal(`(
            SELECT COUNT(*)
            FROM "Likes"
            WHERE "Likes"."listingId" = "Listing"."id"
          )`),
          'likeCount',
        ],
      ],
      order: [
        [Sequelize.literal('"likeCount"'), 'DESC'],
        ['id', 'DESC'],
      ],
      limit,
      include: this.readIncludes(),
    });
  }

  findLikedByUser(userId: number) {
    return this.like.findAll({
      where: { userId },
      include: [
        { model: this.listing, as: 'listing', include: this.readIncludes() },
      ],
    });
  }

  searchTags(query: string) {
    return this.tags.findAll({
      attributes: ['id', 'name'],
      where: query ? { name: { [Op.iLike]: `%${query}%` } } : {},
      order: [['id', 'ASC']],
    });
  }

  async countExistingTags(tagIds: number[], transaction: Transaction) {
    const tags = await this.tags.findAll({
      where: { id: { [Op.in]: tagIds } },
      transaction,
    });
    return tags.length;
  }

  // The row, locked until the transaction ends, or null.
  lockById(id: number, transaction: Transaction) {
    return this.listing.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
  }
}

export = ListingRepository;
