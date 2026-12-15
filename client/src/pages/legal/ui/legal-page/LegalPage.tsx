import React, { type ReactNode } from 'react';
import { Heading, HeadingLevel, HeadingSize } from '@shared/ui/heading/Heading';
import styles from './LegalPage.module.scss';

interface LegalPageProps {
  title: string;
  effectiveDate: string;
  children: ReactNode;
}

export function LegalPage({ title, effectiveDate, children }: LegalPageProps): JSX.Element {
  return (
    <main className={styles.legal_page}>
      <header className={styles.legal_page__header}>
        <Heading level={HeadingLevel.H1} size={HeadingSize.Xl}>
          {title}
        </Heading>
        <p className={styles.legal_page__date}>Действует с {effectiveDate}</p>
      </header>
      {children}
    </main>
  );
}
