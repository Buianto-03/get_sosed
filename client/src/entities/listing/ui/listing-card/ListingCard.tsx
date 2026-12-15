import React from 'react';
import { LuHeart } from 'react-icons/lu';
import { Badge, BadgeSize, BadgeVariant } from '@shared/ui/badge/Badge';
import { Button, ButtonVariant } from '@shared/ui/button/Button';
import { IconButton } from '@shared/ui/button/IconButton';
import { Chip, ChipSize, ChipVariant } from '@shared/ui/chip/Chip';
import { Carousel } from '@shared/ui/carousel/Carousel';
import type { ListingCardData } from '../../model/listing-card';
import styles from './ListingCard.module.scss';

export enum ListingCardVariant {
  Home = 'home',
  Search = 'search',
  Profile = 'profile',
}

export interface ListingCardProps {
  listing: ListingCardData;
  variant?: ListingCardVariant;
  saved: boolean;
  onSavedChange: (saved: boolean) => void;
  onOpen: () => void;
  saveDisabled?: boolean;
  saveError?: string;
}

export function ListingCard({
  listing,
  variant = ListingCardVariant.Search,
  saved,
  onSavedChange,
  onOpen,
  saveDisabled = false,
  saveError,
}: ListingCardProps): JSX.Element {
  const location = [listing.city, listing.district, listing.metro].filter(Boolean).join(' · ');

  return (
    <article className={[styles.card, styles[variant]].join(' ')}>
      <Carousel
        className={styles.card__carousel}
        photos={listing.photos ?? (listing.imageUrl ? [listing.imageUrl] : [])}
        imageAlt={listing.imageAlt || listing.title}
        openLabel={`Открыть объявление: ${listing.title}`}
        onOpen={onOpen}
      />
      <div className={styles.content}>
        <div className={styles.topline}>
          <strong>
            {listing.price === null
              ? 'Цена не указана'
              : `${listing.price.toLocaleString('ru-RU')} ₽`}
          </strong>
          <IconButton
            className={[styles.saveButton, saved && styles.saved].filter(Boolean).join(' ')}
            icon={<LuHeart aria-hidden="true" />}
            label={saved ? 'Убрать из избранного' : 'Сохранить объявление'}
            disabled={saveDisabled}
            aria-pressed={saved}
            onClick={() => onSavedChange(!saved)}
          />
        </div>
        {saveError && <p role="alert">{saveError}</p>}
        {listing.statusLabel && (
          <Badge className={styles.card__status} variant={BadgeVariant.Warning} size={BadgeSize.Sm}>
            {listing.statusLabel}
          </Badge>
        )}
        <h3>{listing.title}</h3>
        {location && <p className={styles.location}>{location}</p>}
        {Boolean(listing.tags?.length) && (
          <div className={styles.tags} aria-label="Условия">
            {listing.tags?.map((tag) => (
              <Chip key={tag} label={tag} size={ChipSize.Sm} variant={ChipVariant.Accent} />
            ))}
          </div>
        )}
        <Button className={styles.detailsButton} variant={ButtonVariant.Secondary} onClick={onOpen}>
          Подробнее
        </Button>
      </div>
    </article>
  );
}
