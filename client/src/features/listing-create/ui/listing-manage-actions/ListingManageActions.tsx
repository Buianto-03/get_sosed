import React, { memo, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch } from '@app/store/hooks';
import {
  deleteListingThunk,
  getListingMutationErrorMessage,
  isListingArchived,
  ListingMutationErrorCode,
  ListingStatus,
  updateListingStatusThunk,
  type Listing,
  type ListingStatusResult,
} from '@entities/listing/model';
import { routes } from '@shared/config/routes';
import { Button, ButtonSize, ButtonVariant } from '@shared/ui/button/Button';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import { Dialog, DialogSize } from '@shared/ui/overlay/Dialog';
import type { ListingManager } from '../../listing-manager';
import {
  getAvailableActions,
  ListingManageAction,
  STATUS_ACTION_SELECTOR,
  toMutationErrorCode,
} from './helper';
import styles from './ListingManageActions.module.scss';

export interface ListingManageActionsProps {
  listing: Pick<Listing, 'id' | 'title' | 'status'>;
  manager: ListingManager;
  size?: ButtonSize;
  className?: string;
  onStatusChanged?: (result: ListingStatusResult) => void;
  onDeleted?: (listingId: number) => void;
}

function ListingManageActionsView({
  listing,
  manager,
  size = ButtonSize.Md,
  className,
  onStatusChanged,
  onDeleted,
}: ListingManageActionsProps): JSX.Element {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [pending, setPending] = useState<ListingManageAction | null>(null);
  const [errorCode, setErrorCode] = useState<ListingMutationErrorCode | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const busy = useRef(false);
  const buttonsRef = useRef<HTMLDivElement>(null);
  const restoreStatusFocus = useRef(false);
  const archived = isListingArchived(listing);
  const actions = getAvailableActions(manager, archived);
  const errorMessage = errorCode ? getListingMutationErrorMessage(errorCode) : null;

  const run = async (action: ListingManageAction, request: () => Promise<void>): Promise<void> => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setPending(action);
    setErrorCode(null);
    try {
      await request();
    } catch (failure) {
      setErrorCode(toMutationErrorCode(failure));
    } finally {
      busy.current = false;
      setPending(null);
    }
  };

  // The status button is disabled while its request runs, so the browser drops
  // its focus to <body>; give it back once the request has settled.
  useLayoutEffect(() => {
    if (pending !== null || !restoreStatusFocus.current) {
      return;
    }
    restoreStatusFocus.current = false;
    if (document.activeElement === document.body || document.activeElement === null) {
      buttonsRef.current
        ?.querySelector<HTMLButtonElement>(STATUS_ACTION_SELECTOR)
        ?.focus();
    }
  }, [pending]);

  const changeStatus = (status: ListingStatus): void => {
    const action =
      status === ListingStatus.Archived ? ListingManageAction.Archive : ListingManageAction.Restore;
    restoreStatusFocus.current = true;
    void run(action, async () => {
      try {
        const result = await dispatch(
          updateListingStatusThunk({ id: listing.id, status }),
        ).unwrap();
        onStatusChanged?.(result);
      } catch (failure) {
        // Already deleted (for example in another tab): handle it like a deletion.
        if (failure === ListingMutationErrorCode.NotFound) {
          onDeleted?.(listing.id);
          return;
        }
        throw failure;
      }
    });
  };

  const confirmDelete = (): void => {
    void run(ListingManageAction.Delete, async () => {
      await dispatch(deleteListingThunk(listing.id)).unwrap();
      setConfirmOpen(false);
      onDeleted?.(listing.id);
    });
  };

  const closeDialog = (): void => {
    if (pending !== ListingManageAction.Delete) {
      setConfirmOpen(false);
      setErrorCode(null);
    }
  };

  return (
    <div
      className={[styles.listing_manage_actions, className].filter(Boolean).join(' ')}
      role="group"
      aria-label={`Управление объявлением: ${listing.title || 'Объявление'}`}
    >
      <div ref={buttonsRef} className={styles.listing_manage_actions__buttons}>
        {actions.edit && (
          <Button
            variant={ButtonVariant.Secondary}
            size={size}
            disabled={pending !== null}
            onClick={() => navigate(routes.listingEdit(listing.id))}
          >
            Редактировать
          </Button>
        )}
        {(actions.archive || actions.restore) && (
          // One button for both directions keeps the same DOM node, so focus
          // stays in place when the label flips.
          <Button
            data-listing-status-action
            variant={ButtonVariant.Secondary}
            size={size}
            disabled={pending !== null}
            loading={
              pending === ListingManageAction.Archive || pending === ListingManageAction.Restore
            }
            onClick={() =>
              changeStatus(actions.restore ? ListingStatus.Active : ListingStatus.Archived)
            }
          >
            {actions.restore ? 'Вернуть в публикацию' : 'Снять с публикации'}
          </Button>
        )}
        {actions.remove && (
          <Button
            variant={ButtonVariant.Text}
            size={size}
            className={styles.listing_manage_actions__delete}
            disabled={pending !== null}
            onClick={() => {
              setErrorCode(null);
              setConfirmOpen(true);
            }}
          >
            Удалить
          </Button>
        )}
      </div>
      {errorMessage && !confirmOpen && <Alert variant={AlertVariant.Error}>{errorMessage}</Alert>}
      <Dialog
        open={confirmOpen}
        onClose={closeDialog}
        title="Удалить объявление?"
        size={DialogSize.Sm}
      >
        <div className={styles.listing_manage_actions__dialog}>
          <p>
            Объявление «{listing.title || 'Объявление'}» и его фотографии будут удалены без
            возможности восстановления.
          </p>
          {errorMessage && <Alert variant={AlertVariant.Error}>{errorMessage}</Alert>}
          <div className={styles.listing_manage_actions__buttons}>
            <Button
              loading={pending === ListingManageAction.Delete}
              disabled={pending !== null}
              onClick={confirmDelete}
            >
              Удалить объявление
            </Button>
            <Button
              data-autofocus
              variant={ButtonVariant.Secondary}
              disabled={pending === ListingManageAction.Delete}
              onClick={closeDialog}
            >
              Отмена
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

// Rendered under every own listing card; the profile re-renders for unrelated collection state.
export const ListingManageActions = memo(ListingManageActionsView);
