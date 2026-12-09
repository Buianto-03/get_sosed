import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getTagCatalogView, TagCatalogState, type TagCatalog } from '@entities/listing/model';
import type { UploadAreaPhoto } from '@shared/ui/upload-area/UploadArea';
import {
  hasValidPhotos,
  ListingCreatePublishState,
  ListingCreateStep,
  ListingEditorMode,
  MAX_LISTING_PHOTOS,
  validatePrice,
  validateRoom,
  type ExistingListingPhoto,
  type ListingDraft,
  type ListingSubmission,
} from '../../model';
import { ListingCreateForm } from '../listing-create-form/ListingCreateForm';
import { PhotosStep } from '../photos-step/PhotosStep';
import { PriceRulesStep } from '../price-rules-step/PriceRulesStep';
import { ReviewStep } from '../review-step/ReviewStep';
import { RoomStep } from '../room-step/RoomStep';
import { emptyDraft, toggleId } from './helper';
import styles from './ListingEditor.module.scss';

export interface ListingEditorProps {
  tagCatalog: TagCatalog;
  mode?: ListingEditorMode;
  initialStep?: ListingCreateStep;
  initialDraft?: Partial<ListingDraft>;
  initialPhotos?: UploadAreaPhoto[];
  initialAttemptedSteps?: ListingCreateStep[];
  initialPublishState?: ListingCreatePublishState;
  // Photos already stored for the edited listing (edit mode only).
  existingPhotos?: ExistingListingPhoto[];
  onSubmit?: (submission: ListingSubmission) => Promise<void> | void;
}

export function ListingEditor({
  tagCatalog,
  mode = ListingEditorMode.Create,
  initialStep = ListingCreateStep.Room,
  initialDraft,
  initialPhotos = [],
  initialAttemptedSteps = [],
  initialPublishState = ListingCreatePublishState.Idle,
  existingPhotos = [],
  onSubmit,
}: ListingEditorProps): JSX.Element {
  const [draft, setDraft] = useState<ListingDraft>(() => ({ ...emptyDraft, ...initialDraft }));
  const [attemptedSteps, setAttemptedSteps] = useState(initialAttemptedSteps);
  const [photos, setPhotos] = useState<UploadAreaPhoto[]>(initialPhotos);
  const [removedPhotoIds, setRemovedPhotoIds] = useState<number[]>([]);
  const [publishState, setPublishState] = useState(initialPublishState);
  const [publishErrorCode, setPublishErrorCode] = useState<string | undefined>();
  const [validationError, setValidationError] = useState('');
  const publishing = useRef(false);
  const photosRef = useRef<UploadAreaPhoto[]>(initialPhotos);
  const keptPhotos = existingPhotos.filter(({ id }) => !removedPhotoIds.includes(id));

  useEffect(
    () => () => {
      photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    },
    [],
  );

  const handlePhotosChange = (nextPhotos: UploadAreaPhoto[]): void => {
    const nextUrls = new Set(nextPhotos.map((photo) => photo.previewUrl));
    photosRef.current.forEach((photo) => {
      if (!nextUrls.has(photo.previewUrl)) {
        URL.revokeObjectURL(photo.previewUrl);
      }
    });
    photosRef.current = nextPhotos;
    setPhotos(nextPhotos);
  };

  const canContinue = (step: ListingCreateStep): boolean => {
    setAttemptedSteps((current) => (current.includes(step) ? current : [...current, step]));
    if (step === ListingCreateStep.Room) {
      return Object.keys(validateRoom(draft)).length === 0;
    }
    if (step === ListingCreateStep.PriceRules) {
      const { byId } = getTagCatalogView(tagCatalog.tags);
      return (
        tagCatalog.state === TagCatalogState.Ready &&
        Object.keys(validatePrice(draft)).length === 0 &&
        draft.tagIds.every((id) => byId.has(id))
      );
    }
    if (step === ListingCreateStep.Photos) {
      const valid = hasValidPhotos(photos, keptPhotos.length);
      setValidationError(
        valid ? '' : `Добавьте от 1 до ${MAX_LISTING_PHOTOS} фото JPG/PNG/WebP до 10 МБ каждое.`,
      );
      return valid;
    }
    return true;
  };

  const updateDraft = (field: keyof Omit<ListingDraft, 'tagIds'>, value: string): void => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const updateRule = useCallback((rule: number, checked: boolean): void => {
    setDraft((current) => ({
      ...current,
      tagIds: checked
        ? [...new Set([...current.tagIds, rule])]
        : current.tagIds.filter((selectedRule) => selectedRule !== rule),
    }));
  }, []);

  const toggleExistingPhoto = (photoId: number): void => {
    setRemovedPhotoIds((current) => toggleId(current, photoId));
  };

  const publishListing = async (): Promise<void> => {
    if (publishing.current || !onSubmit) {
      return;
    }
    const valid = [ListingCreateStep.Room, ListingCreateStep.PriceRules, ListingCreateStep.Photos]
      .map(canContinue)
      .every(Boolean);
    if (!valid) {
      setValidationError('Проверьте все шаги: обязательные поля, числа, условия и фотографии.');
      return;
    }
    setValidationError('');
    publishing.current = true;
    setPublishState(ListingCreatePublishState.Loading);
    try {
      await onSubmit({ draft, photos, removePhotoIds: removedPhotoIds });
      setPublishState(ListingCreatePublishState.Success);
    } catch (failure) {
      setPublishErrorCode(typeof failure === 'string' ? failure : undefined);
      setPublishState(ListingCreatePublishState.Error);
    } finally {
      publishing.current = false;
    }
  };

  const renderStep = (step: ListingCreateStep): JSX.Element | null => {
    switch (step) {
      case ListingCreateStep.Room: {
        const { title, city, district, address, metro, area, rooms, floor } = draft;
        return (
          <RoomStep
            fields={{ title, city, district, address, metro, area, rooms, floor }}
            showErrors={attemptedSteps.includes(step)}
            onFieldChange={updateDraft}
          />
        );
      }
      case ListingCreateStep.PriceRules:
        return (
          <PriceRulesStep
            fields={{ price: draft.price, description: draft.description }}
            tagIds={draft.tagIds}
            tagCatalog={tagCatalog}
            showErrors={attemptedSteps.includes(step)}
            onFieldChange={updateDraft}
            onRuleChange={updateRule}
          />
        );
      case ListingCreateStep.Photos:
        return (
          <PhotosStep
            photos={photos}
            onPhotosChange={handlePhotosChange}
            existingPhotos={existingPhotos}
            removedPhotoIds={removedPhotoIds}
            onExistingPhotoToggle={toggleExistingPhoto}
          />
        );
      case ListingCreateStep.Review:
        return (
          <ReviewStep
            draft={draft}
            tagCatalog={tagCatalog}
            photos={photos}
            existingPhotos={keptPhotos}
            mode={mode}
            publishState={publishState}
            publishErrorCode={publishErrorCode}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className={styles.listing_editor}>
      <ListingCreateForm
        mode={mode}
        validationError={validationError}
        initialStep={initialStep}
        isPublishing={publishState === ListingCreatePublishState.Loading}
        isPublished={publishState === ListingCreatePublishState.Success}
        canContinue={canContinue}
        onPublish={onSubmit ? publishListing : undefined}
      >
        {renderStep}
      </ListingCreateForm>
    </div>
  );
}
