import React from 'react';
import type { TagCatalog } from '@entities/listing/model';
import type { UploadAreaPhoto } from '@shared/ui/upload-area/UploadArea';
import { ListingEditor } from '@features/listing-create/ui/listing-editor/ListingEditor';
import type {
  ListingCreatePublishState,
  ListingCreateStep,
  ListingDraft,
} from '@features/listing-create/model';
import styles from './ListingCreatePage.module.scss';

export interface ListingCreatePageProps {
  tagCatalog: TagCatalog;
  initialStep?: ListingCreateStep;
  initialDraft?: Partial<ListingDraft>;
  initialPhotos?: UploadAreaPhoto[];
  initialAttemptedSteps?: ListingCreateStep[];
  initialPublishState?: ListingCreatePublishState;
  onPublish?: (draft: ListingDraft, photos: UploadAreaPhoto[]) => Promise<void> | void;
}

export function ListingCreatePage({
  tagCatalog,
  initialStep,
  initialDraft,
  initialPhotos,
  initialAttemptedSteps,
  initialPublishState,
  onPublish,
}: ListingCreatePageProps): JSX.Element {
  return (
    <main className={styles.listing_create_page}>
      <ListingEditor
        tagCatalog={tagCatalog}
        initialStep={initialStep}
        initialDraft={initialDraft}
        initialPhotos={initialPhotos}
        initialAttemptedSteps={initialAttemptedSteps}
        initialPublishState={initialPublishState}
        onSubmit={onPublish ? ({ draft, photos }) => onPublish(draft, photos) : undefined}
      />
    </main>
  );
}
