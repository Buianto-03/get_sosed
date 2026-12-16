import Sequelize = require('sequelize');
import ListingRepository = require('../repositories/listingRepository');
import listingFilters = require('./listingFilters');
import pagination = require('../validation/pagination');

const { Op } = Sequelize;
const { invalidPagination, parsePageValue, encodeCursor, decodeCursor } =
  pagination;
const {
  getSelectedTagIds,
  getLocationWhere,
  getListingWhere,
  buildTagMatchCondition,
} = listingFilters;

type Filters = Parameters<typeof getListingWhere>[0];

class ListingService {
  constructor(private readonly listingRepository: ListingRepository) {}

  async getMine(
    userId: number,
    { limit = 12, cursor }: { limit?: unknown; cursor?: unknown } = {},
  ) {
    const pageSize = parsePageValue(limit);
    if (pageSize > 50) {
      throw invalidPagination();
    }
    const position = cursor === undefined ? null : decodeCursor(cursor);
    const total = await this.listingRepository.countByOwner(userId);
    const rows = await this.listingRepository.findOwnPage(
      userId,
      position,
      pageSize,
    );
    const items = rows.slice(0, pageSize);
    const last = items[items.length - 1];
    const nextCursor =
      rows.length > pageSize && last ? encodeCursor(last) : null;
    return { items, total, limit: pageSize, nextCursor };
  }

  async getListingById(id: number) {
    return this.listingRepository.findReadById(id);
  }

  async likedListings(id: number) {
    return this.listingRepository.findLikedByUser(id);
  }

  async getFilteredListingsPage(
    filters: Filters,
    { page = 1, limit = 8 }: { page?: unknown; limit?: unknown } = {},
  ) {
    const currentPage = parsePageValue(page);
    const pageSize = parsePageValue(limit);
    const offset = (currentPage - 1) * pageSize;
    if (pageSize > 50 || !Number.isSafeInteger(offset)) {
      throw invalidPagination();
    }

    const selectedTagIds = getSelectedTagIds(filters.tags);
    const locationWhere = getLocationWhere(filters);
    const where = getListingWhere(filters);
    if (selectedTagIds.length > 0) {
      const hasOutOfRangeTagId = selectedTagIds.some((id) => id > 2147483647);
      if (hasOutOfRangeTagId) {
        return { items: [], total: 0, page: currentPage, limit: pageSize };
      } else {
        where.id = { [Op.in]: buildTagMatchCondition(selectedTagIds) };
      }
    }

    const { rows, count } = await this.listingRepository.findFilteredPage({
      where,
      locationWhere,
      offset,
      limit: pageSize,
    });
    return { items: rows, total: count, page: currentPage, limit: pageSize };
  }

  async getFreshListings({ limit = 3 }: { limit?: unknown } = {}) {
    const pageSize = parsePageValue(limit);
    if (pageSize > 3) {
      throw invalidPagination();
    }
    return this.listingRepository.findFresh(pageSize);
  }

  async getTagsLikeStr(str: string) {
    return this.listingRepository.searchTags(str);
  }

  async getTopListingsByLikes() {
    return this.listingRepository.findTopByLikes(4);
  }
}

export = ListingService;
