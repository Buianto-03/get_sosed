import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { listingService } from '@entities/listing/api/listingService';
import type { Listing } from '@entities/listing/model';
import { EditableListingStatus } from './helper';
import { useEditableListing } from './use-editable-listing';

const makeListing = (id: number): Listing => ({ id, title: `Listing ${id}` }) as Listing;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useEditableListing', () => {
  it('never returns the previous listing for a new id', async () => {
    vi.spyOn(listingService, 'getListingById').mockImplementation(async (id: number) =>
      makeListing(id),
    );
    const seen: Array<Listing | null> = [];
    const { result, rerender } = renderHook(
      ({ id }) => {
        const value = useEditableListing(id);
        if (id === 2) {
          seen.push(value.listing);
        }
        return value;
      },
      { initialProps: { id: 1 } },
    );
    await waitFor(() => expect(result.current.listing?.id).toBe(1));

    rerender({ id: 2 });
    expect(result.current.status).toBe(EditableListingStatus.Loading);
    await waitFor(() => expect(result.current.listing?.id).toBe(2));
    expect(seen.every((listing) => listing === null || listing.id === 2)).toBe(true);
  });

  it('uses the cached listing synchronously without a request', () => {
    const load = vi.spyOn(listingService, 'getListingById');
    const cached = makeListing(1);
    const { result } = renderHook(() => useEditableListing(1, cached));
    expect(result.current.status).toBe(EditableListingStatus.Ready);
    expect(result.current.listing).toBe(cached);
    expect(load).not.toHaveBeenCalled();
  });

  it('resets the retry attempt for a new id', async () => {
    const load = vi
      .spyOn(listingService, 'getListingById')
      .mockRejectedValueOnce(new Error('boom'))
      .mockImplementation(async (id: number) => makeListing(id));
    const cached = makeListing(2);
    const { result, rerender } = renderHook(({ id }) => useEditableListing(id, cached), {
      initialProps: { id: 1 },
    });
    await waitFor(() => expect(result.current.status).toBe(EditableListingStatus.Error));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.listing?.id).toBe(1));

    rerender({ id: 2 });
    expect(result.current.listing).toBe(cached);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
