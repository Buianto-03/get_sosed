import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@app/store/hooks';
import { ListingHeader } from '@widgets/listing-header/ListingHeader';
import { ListingDetails } from '@widgets/listing-details/listing-details/ListingDetails';
import { PersonSummary } from '@entities/person/ui/PersonSummary';
import {
  ARCHIVED_LISTING_LABEL,
  getListingByIdThunk,
  isListingArchived,
  ListingDetailStatus,
  selectChosenListing,
  selectListingDetailStatus,
} from '@entities/listing/model';
import { UserStatus } from '@entities/session/model/authModel';
import { useSavedListing } from '@features/liked-listings/model/use-saved-listing';
import { useSavedCollectionStatus } from '@features/liked-listings/model/use-saved-collection-status';
import { getListingManager, ListingManager } from '@features/listing-create/listing-manager';
import { Button } from '@shared/ui/button/Button';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import { Link } from '@shared/ui/link/Link';
import { EmptyState } from '@shared/ui/feedback/EmptyState';
import { Spinner } from '@shared/ui/feedback/Spinner';
import { YMap } from '@shared/ui/y-map/YMap';
import { SUPPORT_EMAIL } from '@shared/config/env';
import { getMediaUrl } from '@shared/config/media';
import { routes } from '@shared/config/routes';
import { getAuthenticationPath } from '@shared/lib/navigation/safe-return-to';
import { complaintHref, searchDestination, toListingDetails } from './helper';
import { useInterestedPeople } from './use-interested-people';
import styles from './ListingRoute.module.scss';

// Only owners and admins see these actions: guests do not download them.
const ListingManageActions = lazy(() =>
  import('@features/listing-create/ui/listing-manage-actions/ListingManageActions').then(
    (module) => ({ default: module.ListingManageActions }),
  ),
);

export default function ListingRoute(): JSX.Element {
  const { listingId } = useParams();
  const id = Number(listingId);
  const valid = !!listingId && /^[1-9]\d*$/.test(listingId) && Number.isSafeInteger(id);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const chosenListing = useAppSelector(selectChosenListing);
  const detailStatus = useAppSelector(selectListingDetailStatus);
  const user = useAppSelector((state) => state.auth.user);
  const saved = useSavedListing(id);
  const savedCollection = useSavedCollectionStatus();
  const [attempt, setAttempt] = useState(0);
  const ownerId = user.status === UserStatus.Logged ? user.id : null;
  const interested = useInterestedPeople(valid ? id : null, ownerId);
  useEffect(() => {
    if (!valid) {
      return undefined;
    }
    const request = dispatch(getListingByIdThunk(id));
    return () => request.abort();
  }, [dispatch, id, valid, attempt]);
  // Keeps the photo array stable for the gallery while the page re-renders for saved state.
  const details = useMemo(
    () => (chosenListing ? toListingDetails(chosenListing) : null),
    [chosenListing],
  );
  const message = (receiverId: number, withListing = false): void => {
    const to = routes.messageThread(receiverId) + (withListing ? `?listingId=${id}` : '');
    navigate(user.status === UserStatus.Logged ? to : getAuthenticationPath(routes.signIn, to));
  };
  if (!valid || detailStatus === ListingDetailStatus.NotFound) {
    return (
      <main className={styles.listing__page}>
        <EmptyState
          titleAs="h1"
          title="Объявление не найдено"
          description="Возможно, его удалили или ссылка введена неверно."
          action={<Button onClick={() => navigate(routes.listings)}>К объявлениям</Button>}
        />
      </main>
    );
  }
  if (detailStatus === ListingDetailStatus.Error) {
    return (
      <main className={styles.listing__page}>
        <Alert variant={AlertVariant.Error}>Не удалось загрузить объявление.</Alert>
        <Button onClick={() => setAttempt((value) => value + 1)}>Повторить</Button>
      </main>
    );
  }
  const listing = chosenListing;
  if (
    !listing ||
    !details ||
    listing.id !== id ||
    detailStatus !== ListingDetailStatus.Ready
  ) {
    return <Spinner label="Загрузка объявления" />;
  }
  const authorId = listing.userId;
  const manager = getListingManager(user, listing);
  const archived = isListingArchived(listing);
  let headerActions: React.ReactNode = null;
  // While the session is being restored the viewer is unknown: show neither actions nor complaint.
  if (user.status === UserStatus.Pending) {
    headerActions = null;
  } else if (manager) {
    headerActions = (
      <Suspense fallback={null}>
        <ListingManageActions
          listing={listing}
          manager={manager}
          onDeleted={() =>
            navigate(manager === ListingManager.Owner ? routes.profile : routes.listings, {
              replace: true,
            })
          }
        />
      </Suspense>
    );
  } else if (SUPPORT_EMAIL) {
    headerActions = <Link href={complaintHref(SUPPORT_EMAIL, listing.id)}>Пожаловаться</Link>;
  }

  return (
    <main className={styles.listing__page}>
      <ListingHeader
        title={details.title}
        photos={details.photos}
        statusLabel={archived ? ARCHIVED_LISTING_LABEL : undefined}
        actions={headerActions}
        onBack={() => navigate(searchDestination(location.state))}
      />
      {savedCollection.error && (
        <Alert variant={AlertVariant.Error}>
          {savedCollection.error}
          <Button onClick={savedCollection.reload}>Повторить загрузку избранного</Button>
        </Alert>
      )}
      {saved.error && <Alert variant={AlertVariant.Error}>{saved.error}</Alert>}
      <ListingDetails
        saved={saved.saved}
        saveDisabled={saved.disabled}
        contactDisabled={!authorId || (user.status === UserStatus.Logged && user.id === authorId)}
        contactHidden={archived}
        saveHidden={archived || (user.status === UserStatus.Logged && user.id === authorId)}
        onContact={() => {
          if (authorId) {
            message(authorId, true);
          }
        }}
        onSavedChange={() => saved.toggle(listing)}
        information={details.information}
        contact={details.contact}
        map={
          listing.location?.coordinates ? (
            <YMap location={listing.location.coordinates} />
          ) : (
            <p>Координаты не указаны</p>
          )
        }
        interested={
          <>
            {interested.loading && <Spinner label="Загрузка заинтересованных" />}
            {interested.error && (
              <>
                <Alert variant={AlertVariant.Error}>Не удалось загрузить заинтересованных.</Alert>
                <Button onClick={interested.retry}>Повторить</Button>
              </>
            )}
            {!interested.loading && !interested.error && (
              <div className={styles.listing__people}>
                {interested.people.map((like) => (
                  <PersonSummary
                    key={like.id}
                    name={like.User?.name || 'Пользователь'}
                    avatarUrl={getMediaUrl(like.User?.UserProfile?.photo)}
                    description={like.User?.UserProfile?.about ?? undefined}
                    action={
                      user.status === UserStatus.Logged && user.id === like.userId ? undefined : (
                        <Button onClick={() => message(like.userId)}>Написать</Button>
                      )
                    }
                  />
                ))}
                {interested.people.length === 0 && <p>Пока никто не сохранил объявление</p>}
              </div>
            )}
          </>
        }
      />
    </main>
  );
}
