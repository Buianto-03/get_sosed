import React, { type ReactNode } from 'react';
import { ListingInformation, type ListingInformationData } from '../listing-information/ListingInformation';
import { ListingContactCard, type ListingContactData } from '../listing-contact-card/ListingContactCard';
import styles from './ListingDetails.module.scss';

interface ListingDetailsProps {
  information: ListingInformationData;
  contact: ListingContactData;
  saved: boolean;
  contactDisabled?: boolean;
  // Hides the author and the contact action, for example for an archived listing.
  contactHidden?: boolean;
  saveDisabled?: boolean;
  saveHidden?: boolean;
  map?: ReactNode;
  interested?: ReactNode;
  onContact: () => void;
  onSavedChange: (saved: boolean) => void;
}

export function ListingDetails({
  information,
  contact,
  saved,
  contactDisabled = false,
  contactHidden = false,
  saveDisabled,
  saveHidden = false,
  map,
  interested,
  onContact,
  onSavedChange,
}: ListingDetailsProps): JSX.Element {
  return (
    <div className={styles.listingDetails}>
      <div className={styles.listingDetails__grid}>
        <ListingInformation information={information} map={map} interested={interested} />
        <ListingContactCard
          contact={contact}
          saved={saved}
          saveDisabled={saveDisabled}
          saveHidden={saveHidden}
          contactDisabled={contactDisabled}
          contactHidden={contactHidden}
          onContact={onContact}
          onSavedChange={onSavedChange}
        />
      </div>
    </div>
  );
}
