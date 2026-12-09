import React, { type ReactNode } from 'react';
import { LuArrowLeft } from 'react-icons/lu';
import {
  ListingGallery,
  type ListingPhoto,
} from '@entities/listing/ui/listing-gallery/ListingGallery';
import { Badge, BadgeSize, BadgeVariant } from '@shared/ui/badge/Badge';
import { Button, ButtonSize, ButtonVariant } from '@shared/ui/button/Button';
import { Heading, HeadingLevel, HeadingSize } from '@shared/ui/heading/Heading';
import styles from './ListingHeader.module.scss';

export interface ListingHeaderProps {
  title: string;
  photos: readonly ListingPhoto[];
  onBack: () => void;
  // Status shown above the title, for example for an archived listing.
  statusLabel?: string;
  // Owner, moderation or complaint actions rendered under the title.
  actions?: ReactNode;
}

export function ListingHeader({
  title,
  photos,
  onBack,
  statusLabel,
  actions,
}: ListingHeaderProps): JSX.Element {
  return (
    <div className={styles.listingHeader}>
      <Button
        className={styles.listingHeader__back}
        variant={ButtonVariant.Text}
        size={ButtonSize.Sm}
        onClick={onBack}
      >
        <LuArrowLeft aria-hidden="true" />К результатам
      </Button>
      {statusLabel && (
        <Badge className={styles.listingHeader__status} variant={BadgeVariant.Warning} size={BadgeSize.Md}>
          {statusLabel}
        </Badge>
      )}
      <Heading
        className={styles.listingHeader__title}
        level={HeadingLevel.H1}
        size={HeadingSize.Xl}
      >
        {title}
      </Heading>
      {actions && <div className={styles.listingHeader__actions}>{actions}</div>}
      <ListingGallery photos={photos} />
    </div>
  );
}
