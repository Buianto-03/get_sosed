import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch } from '@app/store/hooks';
import { postListingThunk } from '@features/create-listing/thunks';
import { geocodeAddress } from '@features/create-listing/model/geocode-address';
import { toListingFormData } from '@features/listing-create/model';
import { useTagCatalog } from '@entities/listing/model/use-tag-catalog';
import { routes } from '@shared/config/routes';
import { ListingCreatePage } from '../listing-create-page/ListingCreatePage';
import styles from './ListingCreateRoute.module.scss';

export default function ListingCreateRoute(): JSX.Element {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const catalog = useTagCatalog();
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <div className={styles.publish__route}>
      <ListingCreatePage
        tagCatalog={catalog}
        onPublish={async (draft, photos) => {
          const coordinates = await geocodeAddress(draft.city, draft.address);
          const listing = await dispatch(
            postListingThunk(toListingFormData(draft, photos, { coordinates })),
          ).unwrap();
          if (!mounted.current) {
            return;
          }
          navigate(routes.listingDetails(listing.id), { replace: true });
        }}
      />
    </div>
  );
}
