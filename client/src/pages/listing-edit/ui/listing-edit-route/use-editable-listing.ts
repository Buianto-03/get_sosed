import { useEffect, useState } from 'react';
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
export function useEditableListing(listingId: number | null): EditableListing {
  const [state, setState] = useState<{ status: EditableListingStatus; listing: Listing | null }>(
    () => ({
      status: listingId === null ? EditableListingStatus.NotFound : EditableListingStatus.Loading,
      listing: null,
    }),
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (listingId === null) {
      setState({ status: EditableListingStatus.NotFound, listing: null });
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
