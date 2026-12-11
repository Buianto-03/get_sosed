import { useEffect, useRef, useState } from 'react';
import { listingService } from '@entities/listing/api/listingService';
import type { ListingStatusResult } from '@entities/listing/model';
import { isRequestCanceled } from '@shared/api/cancellation';
import {
  initialMyListings,
  isAwaitingNextPage,
  mergeListings,
  removeListing,
  withListingStatus,
  withoutRemoved,
} from './helper';
import type { MyListingsState } from './helper';

const PAGE_LIMIT = 12;

interface MyListingsResult extends MyListingsState {
  hasMore: boolean;
  loadMore: () => Promise<void>;
  retry: () => void;
  applyStatus: (result: ListingStatusResult) => void;
  remove: (listingId: number) => void;
}

export function useMyListings(userId: number | null): MyListingsResult {
  const [state, setState] = useState(() => initialMyListings(userId));
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const inFlight = useRef(false);
  const controllerRef = useRef<AbortController>();
  const removedIds = useRef(new Set<number>());

  useEffect(() => {
    generation.current += 1;
    const requestGeneration = generation.current;
    const controller = new AbortController();
    controllerRef.current = controller;
    removedIds.current = new Set();
    setState(initialMyListings(userId));
    inFlight.current = userId !== null;
    async function loadFirstPage(): Promise<void> {
      try {
        const result = await listingService.getMine(
          { limit: PAGE_LIMIT },
          { signal: controller.signal },
        );
        if (generation.current !== requestGeneration) {
          return;
        }
        setState((previous) => ({
          ...previous,
          items: withoutRemoved(result.items, removedIds.current),
          total: result.total,
          nextCursor: result.nextCursor,
          loading: false,
        }));
      } catch (error) {
        if (generation.current !== requestGeneration) {
          return;
        }
        setState((previous) => ({
          ...previous,
          loading: false,
          error: isRequestCanceled(error) ? '' : 'Не удалось загрузить ваши объявления.',
        }));
      } finally {
        if (generation.current === requestGeneration) {
          inFlight.current = false;
        }
      }
    }
    if (userId !== null) {
      void loadFirstPage();
    }
    return () => {
      generation.current += 1;
      controller.abort();
    };
  }, [userId, attempt]);

  async function loadMore(): Promise<void> {
    if (
      userId === null ||
      state.ownerId !== userId ||
      state.loading ||
      state.nextCursor === null ||
      inFlight.current
    ) {
      return;
    }
    const cursor = state.nextCursor;
    const requestGeneration = generation.current;
    const signal = controllerRef.current?.signal;
    if (!signal || signal.aborted) {
      return;
    }
    inFlight.current = true;
    setState((previous) => ({ ...previous, loadingMore: true, loadMoreError: '' }));
    try {
      const result = await listingService.getMine({ limit: PAGE_LIMIT, cursor }, { signal });
      if (generation.current !== requestGeneration) {
        return;
      }
      setState((previous) => ({
        ...previous,
        items: mergeListings(previous.items, withoutRemoved(result.items, removedIds.current)),
        total: result.total,
        nextCursor: result.nextCursor,
        loadingMore: false,
      }));
    } catch (error) {
      if (generation.current !== requestGeneration) {
        return;
      }
      setState((previous) => ({
        ...previous,
        loadingMore: false,
        loadMoreError: isRequestCanceled(error) ? '' : 'Не удалось загрузить следующие объявления.',
      }));
    } finally {
      if (generation.current === requestGeneration) {
        inFlight.current = false;
      }
    }
  }

  const retry = (): void => setAttempt((value) => value + 1);

  function applyStatus(result: ListingStatusResult): void {
    setState((previous) => ({ ...previous, items: withListingStatus(previous.items, result) }));
  }

  // Cursors point at a position, so a deletion keeps the loaded pages and any request in flight valid.
  function remove(listingId: number): void {
    removedIds.current.add(listingId);
    setState((previous) => removeListing(previous, listingId));
  }

  // Every loaded card was deleted but older listings remain: fetch the next page.
  const needsNextPage = state.ownerId === userId && isAwaitingNextPage(state) && !state.loading;
  useEffect(() => {
    if (needsNextPage && !state.loadingMore) {
      void loadMore();
    }
  });

  const visibleState = state.ownerId === userId ? state : initialMyListings(userId);
  return {
    ...visibleState,
    loading: visibleState.loading || isAwaitingNextPage(visibleState),
    hasMore: visibleState.nextCursor !== null,
    loadMore,
    retry,
    applyStatus,
    remove,
  };
}
