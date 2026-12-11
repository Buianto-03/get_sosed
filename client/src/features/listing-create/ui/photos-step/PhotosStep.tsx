import React from 'react';
import { Button, ButtonSize, ButtonVariant } from '@shared/ui/button/Button';
import { UploadArea, type UploadAreaPhoto } from '@shared/ui/upload-area/UploadArea';
import { MAX_LISTING_PHOTOS, type ExistingListingPhoto } from '../../model';
import styles from './PhotosStep.module.scss';

export interface PhotosStepProps {
  photos: UploadAreaPhoto[];
  onPhotosChange: (photos: UploadAreaPhoto[]) => void;
  existingPhotos?: ExistingListingPhoto[];
  removedPhotoIds?: number[];
  onExistingPhotoToggle?: (photoId: number) => void;
}

export function PhotosStep({
  photos,
  onPhotosChange,
  existingPhotos = [],
  removedPhotoIds = [],
  onExistingPhotoToggle,
}: PhotosStepProps): JSX.Element {
  const kept = existingPhotos.filter(({ id }) => !removedPhotoIds.includes(id));
  const mainExistingId = kept[0]?.id;
  return (
    <div className={styles.photos_step}>
      <h2>{existingPhotos.length > 0 ? 'Фотографии объявления' : 'Добавьте фотографии'}</h2>
      <p>Выберите фото комнаты и отметьте главное для карточки объявления.</p>
      {existingPhotos.length > 0 && (
        <section className={styles.photos_step__existing} aria-labelledby="listing-existing-photos">
          <h3 id="listing-existing-photos" className={styles.photos_step__subtitle}>
            Сохранённые фотографии
          </h3>
          <p className={styles.photos_step__hint}>
            Первое оставшееся сохранённое фото остаётся главным. Всего в объявлении может быть от 1
            до {MAX_LISTING_PHOTOS} фото.
          </p>
          <ul className={styles.photos_step__grid}>
            {existingPhotos.map((photo, index) => {
              const removed = removedPhotoIds.includes(photo.id);
              const label = `сохранённое фото ${index + 1}`;
              return (
                <li
                  key={photo.id}
                  className={[styles.photos_step__photo, removed && styles.photos_step__photo_removed]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <img
                    className={styles.photos_step__thumbnail}
                    src={photo.src}
                    alt={`Сохранённое фото ${index + 1}`}
                    loading="lazy"
                    decoding="async"
                  />
                  {photo.id === mainExistingId && (
                    <span className={styles.photos_step__badge}>Главное фото</span>
                  )}
                  {removed && <span className={styles.photos_step__badge}>Будет удалено</span>}
                  <Button
                    className={styles.photos_step__action}
                    variant={ButtonVariant.Secondary}
                    size={ButtonSize.Sm}
                    aria-label={removed ? `Вернуть ${label}` : `Удалить ${label}`}
                    onClick={() => onExistingPhotoToggle?.(photo.id)}
                  >
                    {removed ? 'Вернуть' : 'Удалить'}
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <UploadArea
        id="listing-photos"
        label={existingPhotos.length > 0 ? 'Новые фотографии' : 'Фотографии комнаты'}
        maxFiles={Math.max(0, MAX_LISTING_PHOTOS - kept.length)}
        maxFileSizeMb={10}
        value={photos}
        onChange={onPhotosChange}
        mainSelectable={kept.length === 0}
      />
    </div>
  );
}
