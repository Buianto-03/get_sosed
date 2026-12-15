import type { UploadAreaPhoto } from '@shared/ui/upload-area/UploadArea';

export interface ListingDraft {
  title: string;
  city: string;
  district: string;
  address: string;
  metro: string;
  area: string;
  rooms: string;
  floor: string;
  price: string;
  description: string;
  tagIds: number[];
}

export type ListingRoomFields = Pick<
  ListingDraft,
  'title' | 'city' | 'district' | 'address' | 'metro' | 'area' | 'rooms' | 'floor'
>;
export type ListingPriceFields = Pick<ListingDraft, 'price' | 'description'>;

export enum ListingCreateStep {
  Room = 1,
  PriceRules = 2,
  Photos = 3,
  Review = 4,
}

export enum ListingCreatePublishState {
  Idle = 'idle',
  Loading = 'loading',
  Error = 'error',
  Success = 'success',
}
export function validateRoom(draft: ListingRoomFields): Partial<Record<keyof ListingRoomFields, string>> {
  const errors: Partial<Record<keyof ListingRoomFields, string>> = {};
  if (!draft.title.trim() || draft.title.length > 100) {
    errors.title = 'Укажите название комнаты (до 100 символов).';
  }
  if (!draft.city.trim() || draft.city.length > 100) {
    errors.city = 'Укажите город (до 100 символов).';
  }
  if (!draft.address.trim() || draft.address.length > 255) {
    errors.address = 'Укажите адрес (до 255 символов).';
  }
  if (draft.district.length > 100) {
    errors.district = 'Не более 100 символов.';
  }
  if (draft.metro.length > 100) {
    errors.metro = 'Не более 100 символов.';
  }
  (['area', 'rooms', 'floor'] as const).forEach((field) => {
    const value = Number(draft[field]);
    if (!Number.isSafeInteger(value) || value <= 0 || value > 2147483647) {
      errors[field] = 'Введите целое положительное число.';
    }
  });
  return errors;
}
export function validatePrice(draft: ListingPriceFields): Partial<Record<keyof ListingPriceFields, string>> {
  const errors: Partial<Record<keyof ListingPriceFields, string>> = {};
  if (
    !Number.isSafeInteger(Number(draft.price)) ||
    Number(draft.price) <= 0 ||
    Number(draft.price) > 2147483647
  ) {
    errors.price = 'Укажите стоимость аренды целым положительным числом.';
  }
  if (!draft.description.trim() || draft.description.length > 10000) {
    errors.description = 'Добавьте описание объявления (до 10 000 символов).';
  }
  return errors;
}

export enum ListingEditorMode {
  Create = 'create',
  Edit = 'edit',
}

export interface ListingEditorText {
  heading: string;
  stepperLabel: string;
  finalStep: string;
  submit: string;
  submitted: string;
  pending: string;
  failureTitle: string;
  successTitle: string;
  successText: string;
  idleText: string;
}

export const listingEditorText: Record<ListingEditorMode, ListingEditorText> = {
  [ListingEditorMode.Create]: {
    heading: 'Найдём тебе соседа',
    stepperLabel: 'Шаги публикации',
    finalStep: 'Публикация',
    submit: 'Опубликовать',
    submitted: 'Опубликовано',
    pending: 'Публикуем объявление…',
    failureTitle: 'Не удалось опубликовать объявление',
    successTitle: 'Объявление опубликовано',
    successText: 'Объявление доступно на сайте.',
    idleText: 'Проверьте сведения перед публикацией.',
  },
  [ListingEditorMode.Edit]: {
    heading: 'Редактирование объявления',
    stepperLabel: 'Шаги редактирования',
    finalStep: 'Сохранение',
    submit: 'Сохранить изменения',
    submitted: 'Сохранено',
    pending: 'Сохраняем изменения…',
    failureTitle: 'Не удалось сохранить изменения',
    successTitle: 'Изменения сохранены',
    successText: 'Объявление обновлено.',
    idleText: 'Проверьте сведения перед сохранением.',
  },
};

// A photo that is already stored on the server for the edited listing.
export interface ExistingListingPhoto {
  id: number;
  src: string;
}

export interface ListingSubmission {
  draft: ListingDraft;
  photos: UploadAreaPhoto[];
  removePhotoIds: number[];
}

export const MAX_LISTING_PHOTOS = 10;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Validates new uploads and the final photo count (kept existing photos + new files).
export function hasValidPhotos(photos: readonly UploadAreaPhoto[], keptExisting = 0): boolean {
  const total = keptExisting + photos.length;
  return (
    total >= 1 &&
    total <= MAX_LISTING_PHOTOS &&
    photos.every(({ file }) => file.size <= MAX_PHOTO_BYTES && PHOTO_TYPES.includes(file.type))
  );
}

interface ListingFormDataOptions {
  coordinates?: string;
  removePhotoIds?: number[];
}

// Builds the multipart body shared by POST /listings and PATCH /listings/:id.
export function toListingFormData(
  draft: ListingDraft,
  photos: UploadAreaPhoto[],
  { coordinates, removePhotoIds }: ListingFormDataOptions = {},
): FormData {
  const data = new FormData();
  (['title', 'city', 'district', 'address', 'metro', 'rooms', 'floor', 'price'] as const).forEach(
    (field) => data.set(field, draft[field]),
  );
  data.set('body', draft.description);
  data.set('square', draft.area);
  data.set('tagIds', JSON.stringify(draft.tagIds));
  if (coordinates) {
    data.set('coordinates', coordinates);
  }
  if (removePhotoIds) {
    data.set('removePhotoIds', JSON.stringify(removePhotoIds));
  }
  [...photos.filter((photo) => photo.isMain), ...photos.filter((photo) => !photo.isMain)].forEach(
    (photo) => data.append('files', photo.file),
  );
  return data;
}
