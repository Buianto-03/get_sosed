import Sequelize = require('sequelize');
import type { Attributes, WhereAttributeHash, WhereOperators } from 'sequelize';
import db = require('../../db/models');

const { Op } = Sequelize;

type ListingAttributes = Attributes<InstanceType<typeof db.Listing>>;
type LocationAttributes = Attributes<InstanceType<typeof db.Location>>;

interface Filters {
  tags?: { id: unknown }[] | null;
  city?: unknown;
  district?: unknown;
  metro?: unknown;
  priceFrom?: unknown;
  priceTo?: unknown;
  roomsFrom?: unknown;
  roomsTo?: unknown;
}

function getSelectedTagIds(tags: Filters['tags']) {
  return [
    ...new Set(
      (tags || [])
        .map(({ id }) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
}

function getLocationWhere(filters: Filters) {
  const locationClause: WhereAttributeHash<LocationAttributes> = {};
  if (filters.city) {
    locationClause.city = filters.city;
  }
  if (filters.district) {
    locationClause.district = filters.district;
  }
  if (filters.metro) {
    locationClause.metro = filters.metro;
  }
  return locationClause;
}

function getListingWhere(filters: Filters) {
  const whereClause: WhereAttributeHash<ListingAttributes> = {
    status: 'active',
  };
  if (filters.priceFrom || filters.priceTo) {
    const priceRange: WhereOperators<number> = {};
    if (filters.priceFrom !== undefined) {
      priceRange[Op.gte] = Number(filters.priceFrom);
    }
    if (filters.priceTo && filters.priceTo !== 0) {
      priceRange[Op.lte] = Number(filters.priceTo);
    }
    whereClause.price = priceRange;
  }

  if (filters.roomsFrom || filters.roomsTo) {
    const roomsRange: WhereOperators<number> = {};
    if (filters.roomsFrom !== undefined) {
      roomsRange[Op.gte] = Number(filters.roomsFrom);
    }
    if (filters.roomsTo && filters.roomsTo !== 0) {
      roomsRange[Op.lte] = Number(filters.roomsTo);
    }
    whereClause.rooms = roomsRange;
  }
  return whereClause;
}

// Listings that have every one of the tags. The ids are interpolated into SQL,
// so they must be validated positive integers within the column range.
function buildTagMatchCondition(tagIds: number[]) {
  return Sequelize.literal(
    `(SELECT "listingId" FROM "ListingTags" WHERE "tagId" IN (${tagIds.join(', ')}) GROUP BY "listingId" HAVING COUNT(DISTINCT "tagId") = ${tagIds.length})`,
  );
}

export = {
  getSelectedTagIds,
  getLocationWhere,
  getListingWhere,
  buildTagMatchCondition,
};
