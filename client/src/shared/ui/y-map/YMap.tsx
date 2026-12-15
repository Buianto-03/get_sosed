import React, { memo, useMemo } from 'react';
import { YMaps, Map, Placemark } from '@pbe/react-yandex-maps';
import { YANDEX_API_KEY } from '../../config/env';
import { readCoordinates } from './helper';
import styles from './YMap.module.scss';

interface YMapProps {
  location: string;
}

const query = { apikey: YANDEX_API_KEY };

// Placemark compares geometry by reference and moves the live placemark on every new array,
// so the coordinates stay the same array for as long as the location string does.
function YMapView({ location }: YMapProps): JSX.Element {
  const center = useMemo(() => readCoordinates(location), [location]);
  const defaultState = useMemo(() => center && { center, zoom: 15 }, [center]);
  if (!center || !defaultState || !YANDEX_API_KEY) {
    return <p>Карта недоступна: нет координат или ключа карты.</p>;
  }
  return (
    <div className={styles.map__frame}>
      <YMaps query={query}>
        <Map key={location} defaultState={defaultState} width="100%" height="100%">
          <Placemark geometry={center} />
        </Map>
      </YMaps>
    </div>
  );
}

export const YMap = memo(YMapView);
