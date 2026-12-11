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
  const [state, setState] = useState<{ status: EditableListingStatus; listing: Listing | null }>(
    () => {
      if (listingId === null) {
        return { status: EditableListingStatus.NotFound, listing: null };
      }
      return known
        ? { status: EditableListingStatus.Ready, listing: known }
        : { status: EditableListingStatus.Loading, listing: null };
    },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (listingId === null) {
      setState({ status: EditableListingStatus.NotFound, listing: null });
      return undefined;
    }
    const stored = knownRef.current;
    if (stored && attempt === 0) {
      setState({ status: EditableListingStatus.Ready, listing: stored });
      return undefined;
    }
    let active = true;
    const controller = new AbortController();
    setState({ status: EditableListingStatus.Loading, listing: null });
    listingService
      .getListingById(listingId, { signal: controller.signal })
      .then((listing) => {
        if (active) {
          setState({ status: EditableListingStatus.Ready, listing });
        }
      })
      .catch((error: unknown) => {
        if (!active || isRequestCanceled(error)) {
          return;
        }
        const notFound = isAxiosError(error) && error.response?.status === 404;
        setState({
          status: notFound ? EditableListingStatus.NotFound : EditableListingStatus.Error,
          listing: null,
        });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [listingId, attempt]);

  return { ...state, retry: () => setAttempt((value) => value + 1) };
}
