import { describe, expect, it } from 'vitest';
import type { Listing } from '@entities/listing/model';
import { initialMyListings, isAwaitingNextPage, withoutRemoved } from './helper';

const item = (id: number): Listing => ({ id }) as Listing;

describe('isAwaitingNextPage', () => {
  it('is true only when nothing is loaded, more pages exist and no load error is set', () => {
    const base = { ...initialMyListings(1), loading: false };
    expect(isAwaitingNextPage({ ...base, nextCursor: 'c' })).toBe(true);
    expect(isAwaitingNextPage({ ...base, nextCursor: null })).toBe(false);
    expect(isAwaitingNextPage({ ...base, nextCursor: 'c', items: [item(1)] })).toBe(false);
    expect(isAwaitingNextPage({ ...base, nextCursor: 'c', loadMoreError: 'x' })).toBe(false);
  });
});

describe('withoutRemoved', () => {
  it('drops removed ids and keeps the same array when nothing was removed', () => {
    const items = [item(1), item(2)];
    expect(withoutRemoved(items, new Set())).toBe(items);
    expect(withoutRemoved(items, new Set([2])).map(({ id }) => id)).toEqual([1]);
  });
});
