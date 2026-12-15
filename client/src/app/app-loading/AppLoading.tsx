import React from 'react';
import { Spinner, SpinnerSize } from '@shared/ui/feedback/Spinner';
import styles from './AppLoading.module.scss';

export function AppLoading(): JSX.Element {
  return (
    <div className={styles.app_loading}>
      <Spinner size={SpinnerSize.Lg} label="Загрузка страницы" />
    </div>
  );
}
