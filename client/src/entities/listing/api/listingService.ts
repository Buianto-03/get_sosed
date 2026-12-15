import type { AxiosInstance } from 'axios';
import axiosInstance from '@shared/api/client';
import type { ReadOptions } from '@shared/api/cancellation';
import {
  listingSchema,
  collectionListingSchema,
  filteredListingPageSchema,
  listingStatusResultSchema,
  ownListingPageSchema,
  tagSchema,
} from '../model/listingModel';
import type {
  ListingPage,
  Listing,
  ListingFilters,
  ListingStatus,
  ListingStatusResult,
  OwnListingPage,
  TagType,
} from '../model/listingModel';
import { likedListingSchema, type LikedListing } from '../model/likedListingsModel';

class ListingService {
  constructor(private client: AxiosInstance) {}

  async getMine(
    { limit, cursor }: { limit?: number; cursor?: string } = {},
    options?: ReadOptions,
  ): Promise<OwnListingPage> {
    const params: { limit?: number; cursor?: string } = {};
    if (limit !== undefined) {
      params.limit = limit;
    }
    if (cursor !== undefined) {
      params.cursor = cursor;
    }
    const response = await this.client.get('/listings/mine', { ...options, params });
    return ownListingPageSchema.parse(response.data);
  }

  async getLikedListings(options?: ReadOptions): Promise<LikedListing[]> {
    const response = await this.client.get('/listings/liked', options);
    return likedListingSchema.array().parse(response.data);
  }

  async createListing(listing: FormData): Promise<Listing> {
    try {
      const response = await this.client.post('/listings', listing, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      return listingSchema.parse(response.data);
    } catch (error) {
      return Promise.reject(error);
    }
  }

  async updateListing(id: Listing['id'], listing: FormData): Promise<Listing> {
    const response = await this.client.patch(`/listings/${id}`, listing, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return listingSchema.parse(response.data);
  }

  async updateListingStatus(
    id: Listing['id'],
    status: ListingStatus,
  ): Promise<ListingStatusResult> {
    const response = await this.client.patch(`/listings/${id}/status`, { status });
    return listingStatusResultSchema.parse(response.data);
  }

  async deleteListing(id: Listing['id']): Promise<void> {
    await this.client.delete(`/listings/${id}`);
  }

  async getFilteredListingsPage(
    filters: ListingFilters & { tags: TagType[] },
    page: number = 1,
    limit: number = 8,
    options?: ReadOptions,
  ): Promise<ListingPage> {
    const response = await this.client.post('/listings/filters/page', filters, {
      ...options,
      params: { page, limit },
    });
    return filteredListingPageSchema.parse(response.data);
  }

  async getFreshListings(limit: number = 3, options?: ReadOptions): Promise<Listing[]> {
    const response = await this.client.get('/listings/fresh', {
      ...options,
      params: { limit },
    });
    return collectionListingSchema.array().max(3).parse(response.data);
  }

  async getListingById(id: Listing['id'], options?: ReadOptions): Promise<Listing> {
    const response = await this.client.get(`/listings/${id}`, options);
    return listingSchema.parse(response.data);
  }

  async getTagsBySearch(query: string, options?: ReadOptions): Promise<TagType[]> {
    const response = await this.client.get('/listings/tags', { ...options, params: { query } });
    return tagSchema.array().parse(response.data);
  }

  async getTopListings(options?: ReadOptions): Promise<Listing[]> {
    const response = await this.client.get('/listings/top', options);
    return listingSchema.array().parse(response.data);
  }
}

export const listingService = new ListingService(axiosInstance);
