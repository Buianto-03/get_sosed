import React, { useEffect } from 'react';
import { useRouteError } from 'react-router-dom';
import { Heading, HeadingLevel, HeadingSize } from '@shared/ui/heading/Heading';
import { reloadOnceForChunkError } from './helper';
import styles from './ErrorPage.module.scss';

export function ErrorPage(): JSX.Element {
  const error = useRouteError();

  useEffect(() => {
    reloadOnceForChunkError(error);
  }, [error]);

  return (
    <main className={styles.error_page}>
      <Heading className={styles.error_page__title} level={HeadingLevel.H1} size={HeadingSize.Xl}>
        Что-то пошло не так
      </Heading>
      <p className={styles.error_page__description}>
        Не удалось открыть страницу. Обновите её или попробуйте зайти позже.
      </p>
      <button
        type="button"
        className={styles.error_page__action}
        onClick={() => window.location.reload()}
      >
        Обновить страницу
      </button>
    </main>
  );
}
