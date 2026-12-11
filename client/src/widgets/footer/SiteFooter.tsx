import React, { memo } from 'react';
import { NavLink } from 'react-router-dom';
import { SUPPORT_EMAIL } from '@shared/config/env';
import { routes } from '@shared/config/routes';
import styles from './SiteFooter.module.scss';

function SiteFooterView(): JSX.Element {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <strong>GETSOSED</strong>
          <span>Жильё и люди рядом</span>
        </div>
        <nav className={styles.links} aria-label="Навигация в подвале">
          <NavLink to={routes.about}>О нас</NavLink>
          <NavLink to={routes.listings}>Поиск</NavLink>
          <NavLink to={routes.listingCreate}>Разместить объявление</NavLink>
          <NavLink to={routes.privacy}>Конфиденциальность</NavLink>
          <NavLink to={routes.terms}>Соглашение</NavLink>
          {SUPPORT_EMAIL && <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>}
        </nav>
      </div>
    </footer>
  );
}

// Static content: only its NavLinks follow navigation.
export const SiteFooter = memo(SiteFooterView);
