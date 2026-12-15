import React, { type ReactNode } from 'react';
import styles from './EmptyState.module.scss';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
  // Use h1 when the state is the whole page, for example a missing listing.
  titleAs?: 'h1' | 'h2' | 'h3';
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
  titleAs: Title = 'h3',
}: EmptyStateProps): JSX.Element {
  return (
    <section
      className={[styles.emptyState, className].filter(Boolean).join(' ')}
      aria-live="polite"
    >
      {icon && (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      )}
      <Title className={styles.title}>{title}</Title>
      {description && <p className={styles.description}>{description}</p>}
      {action && <div className={styles.action}>{action}</div>}
    </section>
  );
}
