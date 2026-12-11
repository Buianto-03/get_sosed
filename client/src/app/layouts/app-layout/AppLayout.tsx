import React, { useCallback, useMemo, useState } from 'react';
import { useLocation, Outlet } from 'react-router-dom';
import { logoutThunk } from '@features/logout/thunks';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import { RoutePattern } from '@shared/config/routes';
import { MobileNavigation } from '@widgets/mobile-navigation/MobileNavigation';
import { selectIsLoggedIn, selectSessionRateLimited } from '@entities/session/model/authSelectors';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { SiteLayout } from '../site-layout/SiteLayout';
import { getAvailableRoutes, mobileItems } from './helper';

export default function AppLayout(): JSX.Element {
  const dispatch = useAppDispatch();
  const location = useLocation();
  const isLoggedIn = useAppSelector(selectIsLoggedIn);
  const sessionRateLimited = useAppSelector(selectSessionRateLimited);
  const [logoutError, setLogoutError] = useState(false);
  const fullscreenChat = useMemo(
    () =>
      location.pathname === String(RoutePattern.Messages) ||
      location.pathname.startsWith(`${RoutePattern.Messages}/`),
    [location.pathname],
  );

  const availableRoutes = useMemo(() => getAvailableRoutes(isLoggedIn), [isLoggedIn]);

  // Stable props let the memoized header and footer skip this layout's re-renders.
  const signOut = useCallback((): void => {
    void dispatch(logoutThunk())
      .unwrap()
      .then(() => setLogoutError(false))
      .catch(() => setLogoutError(true));
  }, [dispatch]);
  const bottomNavigation = useMemo(() => <MobileNavigation items={mobileItems} />, []);

  return (
    <SiteLayout
      onSignOut={isLoggedIn ? signOut : undefined}
      availableRoutes={availableRoutes}
      fullscreenChat={fullscreenChat}
      bottomNavigation={bottomNavigation}
    >
      {logoutError && (
        <Alert variant={AlertVariant.Error} title="Не удалось выйти">
          Проверьте соединение и попробуйте ещё раз.
        </Alert>
      )}
      {sessionRateLimited && (
        <Alert variant={AlertVariant.Warning}>
          Слишком много запросов, попробуйте обновить страницу через минуту
        </Alert>
      )}
      <Outlet />
    </SiteLayout>
  );
}
