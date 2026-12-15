import React, { type ReactNode } from 'react';
import { Heading, HeadingLevel, HeadingSize } from '@shared/ui/heading/Heading';
import styles from './LegalSection.module.scss';

interface LegalSectionProps {
  id?: string;
  title: string;
  children: ReactNode;
}

export function LegalSection({ id, title, children }: LegalSectionProps): JSX.Element {
  return (
    <section id={id} className={styles.legal_section}>
      <Heading level={HeadingLevel.H2} size={HeadingSize.Md}>
        {title}
      </Heading>
      <div className={styles.legal_section__body}>{children}</div>
    </section>
  );
}
