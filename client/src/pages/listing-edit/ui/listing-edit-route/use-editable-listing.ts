import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { listingService } from '@entities/listing/api/listingService';
import type { Listing } from '@entities/listing/model';
import { isRequestCanceled } from '@shared/api/cancellation';
import { EditableListingStatus } from './helper';

interface EditableListing {
  status: EditableListingStatus;
  listing: Listing | null;
  retry: () => void;
}

// Loads the listing for the edit form directly, so the details state is not replaced.
// A listing already in the store (opened from its details page) is used as is,
// without a spinner or a second request.
export function useEditableListing(
  listingId: number | null,
  cached: Listing | null = null,
): EditableListing {
  const known = cached !== null && cached.id === listingId ? cached : null;
  const knownRef = useRef(known);
  knownRef.current = known;
  const [state, setState] = useState<{
    forId: number | null;
    status: EditableListingStatus;
    listing: Listing | null;
  }>(() => {
    if (listingId === null) {
      return { forId: null, status: EditableListingStatus.NotFound, listing: null };
    }
    return known
      ? { forId: listingId, status: EditableListingStatus.Ready, listing: known }
      : { forId: listingId, status: EditableListingStatus.Loading, listing: null };
  });
  const [attemptState, setAttemptState] = useState({ forId: listingId, attempt: 0 });
  const attempt = attemptState.forId === listingId ? attemptState.attempt : 0;

  useEffect(() => {
    if (listingId === null) {
      setState({ forId: null, status: EditableListingStatus.NotFound, listing: null });
      return undefined;
    }
    const stored = knownRef.current;
    if (stored && attempt === 0) {
      setState({ forId: listingId, status: EditableListingStatus.Ready, listing: stored });
      return undefined;
    }
    let active = true;
    const controller = new AbortController();
    setState({ forId: listingId, status: EditableListingStatus.Loading, listing: null });
    listingService
      .getListingById(listingId, { signal: controller.signal })
      .then((listing) => {
        if (active) {
          setState({ forId: listingId, status: EditableListingStatus.Ready, listing });
        }
      })
      .catch((error: unknown) => {
        if (!active || isRequestCanceled(error)) {
          return;
        }
        const notFound = isAxiosError(error) && error.response?.status === 404;
        setState({
          forId: listingId,
          status: notFound ? EditableListingStatus.NotFound : EditableListingStatus.Error,
          listing: null,
        });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [listingId, attempt]);

  const retry = (): void => setAttemptState({ forId: listingId, attempt: attempt + 1 });
  if (state.forId !== listingId) {
    // The state still belongs to the previous id; never expose it for the new one.
    if (listingId === null) {
      return { status: EditableListingStatus.NotFound, listing: null, retry };
    }
    return known
      ? { status: EditableListingStatus.Ready, listing: known, retry }
      : { status: EditableListingStatus.Loading, listing: null, retry };
  }
  return { status: state.status, listing: state.listing, retry };
}
