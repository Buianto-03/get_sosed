import type { ListingDraft } from '../../model';

export const emptyDraft: ListingDraft = {
  title: '',
  city: '',
  metro: '',
  area: '',
  price: '',
  description: '',
  tagIds: [],
  district: '',
  address: '',
  rooms: '',
  floor: '',
};

export function toggleId(ids: readonly number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((current) => current !== id) : [...ids, id];
}
