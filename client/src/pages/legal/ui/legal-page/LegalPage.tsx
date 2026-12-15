import React from 'react';
import { Heading, HeadingLevel, HeadingSize } from '@shared/ui/heading/Heading';
import { SUPPORT_EMAIL } from '@shared/config/env';
import styles from './LegalPage.module.scss';

interface LegalPageProps {
  title: string;
}

export function LegalPage({ title }: LegalPageProps): JSX.Element {
  return (
    <main className={styles.legal_page}>
      <Heading level={HeadingLevel.H1} size={HeadingSize.Xl}>
        {title}
      </Heading>
      <p className={styles.legal_page__placeholder}>Текст будет предоставлен владельцем сервиса.</p>
      {SUPPORT_EMAIL && (
        <p className={styles.legal_page__contact}>
          Вопросы: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
        </p>
      )}
    </main>
  );
}
