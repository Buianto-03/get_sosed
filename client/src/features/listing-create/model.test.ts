import { describe, expect, it } from 'vitest';
import { UserRole, UserStatus, type UserT } from '@entities/session/model/authModel';
import { getListingManager, ListingManager } from './listing-manager';
import { hasValidPhotos, toListingFormData, type ListingDraft } from './model';

const draft: ListingDraft = {
  title: 'Комната',
  city: 'Казань',
  district: '',
  address: 'Улица, 1',
  metro: '',
  area: '18',
  rooms: '2',
  floor: '3',
  price: '25000',
  description: 'Описание',
  tagIds: [29],
};

const photo = (name: string, isMain = false, type = 'image/webp'): {
  id: string;
  file: File;
  previewUrl: string;
  isMain: boolean;
} => ({ id: name, file: new File(['x'], name, { type }), previewUrl: `blob:${name}`, isMain });

const user = (id: number, role: UserRole): UserT => ({
  status: UserStatus.Logged,
  id,
  name: 'User',
  email: 'a@b.c',
  roleId: 1,
  role,
  emailVerifiedAt: null,
});

describe('listing editor model', () => {
  it('counts kept stored photos towards the 1–10 photo limit', () => {
    expect(hasValidPhotos([], 0)).toBe(false);
    expect(hasValidPhotos([], 1)).toBe(true);
    expect(hasValidPhotos([photo('a')], 9)).toBe(true);
    expect(hasValidPhotos([photo('a'), photo('b')], 9)).toBe(false);
    expect(hasValidPhotos([photo('a', false, 'image/gif')], 1)).toBe(false);
  });

  it('builds the multipart body with removePhotoIds and the main photo first', () => {
    const main = photo('main', true);
    const other = photo('other');
    const data = toListingFormData(draft, [other, main], {
      coordinates: '55.7, 37.6',
      removePhotoIds: [3, 4],
    });
    expect(data.get('body')).toBe('Описание');
    expect(data.get('square')).toBe('18');
    expect(data.get('tagIds')).toBe('[29]');
    expect(data.get('coordinates')).toBe('55.7, 37.6');
    expect(data.get('removePhotoIds')).toBe('[3,4]');
    expect(data.getAll('files')).toEqual([main.file, other.file]);
  });

  it('omits removePhotoIds and coordinates for a new listing', () => {
    const data = toListingFormData(draft, [photo('a', true)]);
    expect(data.has('removePhotoIds')).toBe(false);
    expect(data.has('coordinates')).toBe(false);
  });

  it('resolves who may manage a listing', () => {
    const listing = { userId: 2 };
    expect(getListingManager({ status: UserStatus.Guest }, listing)).toBeNull();
    expect(getListingManager(user(2, UserRole.User), listing)).toBe(ListingManager.Owner);
    expect(getListingManager(user(2, UserRole.Admin), listing)).toBe(ListingManager.Owner);
    expect(getListingManager(user(5, UserRole.Admin), listing)).toBe(ListingManager.Admin);
    expect(getListingManager(user(5, UserRole.User), listing)).toBeNull();
    expect(getListingManager(user(5, UserRole.User), { userId: null })).toBeNull();
  });
});
