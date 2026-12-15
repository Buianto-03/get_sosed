import React from 'react';
import {
  getListingMutationErrorMessage,
  getTagCatalogView,
  getTagLabel,
  ListingMutationErrorCode,
  type TagCatalog,
} from '@entities/listing/model';
import { ListingCard, ListingCardVariant } from '@entities/listing/ui/listing-card/ListingCard';
import { ResendVerification } from '@entities/session/ui/resend-verification/ResendVerification';
import { EMAIL_NOT_VERIFIED_CODE, emailNotVerifiedMessages } from '@shared/config/messages';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import type { UploadAreaPhoto } from '@shared/ui/upload-area/UploadArea';
import {
  ListingCreatePublishState,
  ListingEditorMode,
  listingEditorText,
  type ExistingListingPhoto,
  type ListingDraft,
} from '../../model';
import styles from './ReviewStep.module.scss';

export interface ReviewStepProps {
  draft: ListingDraft;
  tagCatalog: TagCatalog;
  photos: UploadAreaPhoto[];
  publishState: ListingCreatePublishState;
  publishErrorCode?: string;
  mode?: ListingEditorMode;
  // Existing photos that stay after the edit; the first one remains the main photo.
  existingPhotos?: ExistingListingPhoto[];
}

export function ReviewStep({
  draft,
  tagCatalog,
  photos,
  publishState,
  publishErrorCode,
  mode = ListingEditorMode.Create,
  existingPhotos = [],
}: ReviewStepProps): JSX.Element {
  const text = listingEditorText[mode];
  const mainPhoto = photos.find(({ isMain }) => isMain);
  const mainExisting = existingPhotos[0];
  const catalogView = getTagCatalogView(tagCatalog.tags);
  const emailNotVerified = publishErrorCode === EMAIL_NOT_VERIFIED_CODE;
  let errorText = 'Проверьте данные и попробуйте ещё раз.';
  if (emailNotVerified) {
    errorText = emailNotVerifiedMessages.publishWithAction;
  } else if (publishErrorCode && publishErrorCode !== String(ListingMutationErrorCode.Unknown)) {
    errorText = getListingMutationErrorMessage(publishErrorCode);
  }

  return (
    <div className={styles.review_step}>
      <h2>Проверьте объявление</h2>
      <ListingCard
        listing={{
          title: draft.title || 'Новое объявление',
          price: Number(draft.price) || 0,
          imageUrl: mainExisting?.src ?? mainPhoto?.previewUrl,
          imageAlt: (mainExisting ? undefined : mainPhoto?.file.name) ?? 'Главное фото объявления',
          city: draft.city,
          metro: draft.metro ? `м. ${draft.metro}` : '',
          tags: draft.tagIds.map((id) => getTagLabel(catalogView, id)),
        }}
        variant={ListingCardVariant.Profile}
        saved={false}
        saveDisabled
        onSavedChange={() => undefined}
        onOpen={() => undefined}
      />
      <dl className={styles.review_step__details}>
        <div>
          <dt>Адрес</dt>
          <dd>
            {[draft.city, draft.district, draft.address, draft.metro].filter(Boolean).join(', ')}
          </dd>
        </div>
        <div>
          <dt>Комнаты</dt>
          <dd>{draft.rooms}</dd>
        </div>
        <div>
          <dt>Этаж</dt>
          <dd>{draft.floor}</dd>
        </div>
        <div>
          <dt>Площадь комнаты</dt>
          <dd>{draft.area ? `${draft.area} м²` : 'Не указана'}</dd>
        </div>
        <div>
          <dt>Фотографии</dt>
          <dd>{existingPhotos.length + photos.length}</dd>
        </div>
        <div>
          <dt>Описание</dt>
          <dd>{draft.description || 'Не добавлено'}</dd>
        </div>
      </dl>
      {publishState === ListingCreatePublishState.Error && (
        <Alert variant={AlertVariant.Error} title={text.failureTitle}>
          {errorText}
          {emailNotVerified && <ResendVerification />}
        </Alert>
      )}
      {publishState === ListingCreatePublishState.Success && (
        <Alert variant={AlertVariant.Success} title={text.successTitle}>
          {text.successText}
        </Alert>
      )}
      {publishState === ListingCreatePublishState.Idle && (
        <p>{text.idleText}</p>
      )}
    </div>
  );
}
