import React, { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@app/store/hooks';
import { geocodeAddress } from '@features/create-listing/model/geocode-address';
import { getListingManager, ListingManager } from '@features/listing-create/listing-manager';
import { ListingEditorMode, toListingFormData } from '@features/listing-create/model';
import { ListingEditor } from '@features/listing-create/ui/listing-editor/ListingEditor';
import { selectChosenListing, updateListingThunk } from '@entities/listing/model';
import { useTagCatalog } from '@entities/listing/model/use-tag-catalog';
import { selectAuthUser } from '@entities/session/model/authSelectors';
import { routes } from '@shared/config/routes';
import { Button, ButtonVariant } from '@shared/ui/button/Button';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import { EmptyState } from '@shared/ui/feedback/EmptyState';
import { Spinner } from '@shared/ui/feedback/Spinner';
import { Heading, HeadingLevel, HeadingSize } from '@shared/ui/heading/Heading';
import {
  EditableListingStatus,
  parseListingId,
  resolveCoordinates,
  toExistingPhotos,
  toListingDraft,
} from './helper';
import { useEditableListing } from './use-editable-listing';
import styles from './ListingEditRoute.module.scss';

export default function ListingEditRoute(): JSX.Element {
  const { listingId } = useParams();
  const id = parseListingId(listingId);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const user = useAppSelector(selectAuthUser);
  const catalog = useTagCatalog();
  const chosenListing = useAppSelector(selectChosenListing);
  const { status, listing, retry } = useEditableListing(id, chosenListing);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  if (status === EditableListingStatus.Loading) {
    return <Spinner label="Загрузка объявления" />;
  }
  if (status === EditableListingStatus.Error) {
    return (
      <main className={styles.listing_edit}>
        <Alert variant={AlertVariant.Error}>Не удалось загрузить объявление.</Alert>
        <Button onClick={retry}>Повторить</Button>
      </main>
    );
  }
  if (!listing || status === EditableListingStatus.NotFound) {
    return (
      <main className={styles.listing_edit}>
        <EmptyState
          titleAs="h1"
          title="Объявление не найдено"
          description="Возможно, его удалили или ссылка введена неверно."
          action={<Button onClick={() => navigate(routes.listings)}>К объявлениям</Button>}
        />
      </main>
    );
  }
  if (getListingManager(user, listing) !== ListingManager.Owner) {
    return (
      <main className={styles.listing_edit}>
        <Heading level={HeadingLevel.H1} size={HeadingSize.Xl}>
          Нет доступа к редактированию
        </Heading>
        <p className={styles.listing_edit__text}>
          Редактировать объявление может только его автор.
        </p>
        <Button
          variant={ButtonVariant.Secondary}
          onClick={() => navigate(routes.listingDetails(listing.id))}
        >
          К объявлению
        </Button>
      </main>
    );
  }

  return (
    <main className={styles.listing_edit}>
      <ListingEditor
        key={listing.id}
        mode={ListingEditorMode.Edit}
        tagCatalog={catalog}
        initialDraft={toListingDraft(listing)}
        existingPhotos={toExistingPhotos(listing)}
        onSubmit={async ({ draft, photos, removePhotoIds }) => {
          const geocoded = await geocodeAddress(draft.city, draft.address);
          const data = toListingFormData(draft, photos, {
            coordinates: resolveCoordinates(listing, draft, geocoded),
            removePhotoIds,
          });
          await dispatch(updateListingThunk({ id: listing.id, data })).unwrap();
          if (!mounted.current) {
            return;
          }
          navigate(routes.listingDetails(listing.id), { replace: true });
        }}
      />
    </main>
  );
}
