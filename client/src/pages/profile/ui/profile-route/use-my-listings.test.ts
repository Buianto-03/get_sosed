import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { listingService } from '@entities/listing/api/listingService';
import { useMyListings } from './use-my-listings';

afterEach(() => {
  vi.restoreAllMocks();
});

it('keeps the card callbacks stable across renders', async () => {
  vi.spyOn(listingService, 'getMine').mockResolvedValue({
    items: [],
    total: 0,
    limit: 12,
    nextCursor: null,
  });
  const { result, rerender } = renderHook(() => useMyListings(1));
  const first = result.current;
  await waitFor(() => expect(result.current.loading).toBe(false));
  rerender();

  expect(result.current.applyStatus).toBe(first.applyStatus);
  expect(result.current.remove).toBe(first.remove);
  expect(result.current.retry).toBe(first.retry);
});
