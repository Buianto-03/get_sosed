import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@app/store/hooks';
import authService from '@entities/session/api/authService';
import { getAuthErrorInfo, isTooManyRequests } from '@entities/session/api/authErrors';
import { ResendStatus, UserStatus, resendMessages } from '@entities/session/model/authModel';
import { selectIsLoggedIn, selectUserStatus } from '@entities/session/model/authSelectors';
import { refreshSessionThunk } from '@entities/session/model/authThunk';
import { useResendVerification } from '@entities/session/model/use-resend-verification';
import { routes } from '@shared/config/routes';
import { useFocusWhen } from '@shared/lib/focus/use-focus-when';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import { Button } from '@shared/ui/button/Button';
import { Heading, HeadingLevel, HeadingSize } from '@shared/ui/heading/Heading';
import { Surface, SurfacePadding } from '@shared/ui/surface/Surface';
import { VerifyStatus, verifyFailureMessages } from './helper';
import styles from './VerifyEmailRoute.module.scss';

export default function VerifyEmailRoute(): JSX.Element {
  const dispatch = useAppDispatch();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Read once: the token is removed from the address bar right after mount.
  const [token] = useState(() => params.get('token') ?? '');
  const isLoggedIn = useAppSelector(selectIsLoggedIn);
  const sessionStatus = useAppSelector(selectUserStatus);
  const [status, setStatus] = useState(token ? VerifyStatus.Pending : VerifyStatus.Invalid);
  const started = useRef(false);
  const refreshedAfterVerify = useRef(false);
  const { status: resendStatus, resend } = useResendVerification();

  useEffect(() => {
    if (params.has('token')) {
      navigate(pathname, { replace: true });
    }
  }, [navigate, params, pathname]);

  // Refresh once the session is Logged: on a cold load the startup auth check may have
  // read the user before the verification committed, so also cover Pending -> Logged.
  const verified = status === VerifyStatus.Success;
  useEffect(() => {
    if (verified && sessionStatus === UserStatus.Logged && !refreshedAfterVerify.current) {
      refreshedAfterVerify.current = true;
      void dispatch(refreshSessionThunk());
    }
  }, [dispatch, verified, sessionStatus]);

  useEffect(() => {
    // StrictMode mounts effects twice; the ref keeps a single POST per page mount.
    if (started.current || !token) {
      return;
    }
    started.current = true;
    authService
      .verifyEmail(token)
      .then(() => {
        setStatus(VerifyStatus.Success);
      })
      .catch((error: unknown) => {
        const info = getAuthErrorInfo(error);
        if (info.code === 'INVALID_TOKEN') {
          setStatus(VerifyStatus.Invalid);
        } else if (isTooManyRequests(info)) {
          setStatus(VerifyStatus.RateLimited);
        } else {
          setStatus(VerifyStatus.Error);
        }
      });
  }, [token]);

  const resultRef = useFocusWhen<HTMLDivElement>(status !== VerifyStatus.Pending);
  const failed = status !== VerifyStatus.Pending && status !== VerifyStatus.Success;
  const resendDisabled =
    resendStatus === ResendStatus.Pending || resendStatus === ResendStatus.Sent;

  return (
    <main className={styles.verify_email}>
      <Surface padding={SurfacePadding.None} className={styles.verify_email__surface}>
        <Heading level={HeadingLevel.H1} size={HeadingSize.Xl}>
          Подтверждение email
        </Heading>
        <div ref={resultRef} tabIndex={-1} className={styles.verify_email__status} aria-live="polite">
          {status === VerifyStatus.Pending && <p>Подтверждаем адрес…</p>}
          {status === VerifyStatus.Success && (
            <Alert variant={AlertVariant.Success}>Email подтверждён. Спасибо!</Alert>
          )}
          {failed && <Alert variant={AlertVariant.Error}>{verifyFailureMessages[status]}</Alert>}
        </div>
        {failed && isLoggedIn && (
          <div className={styles.verify_email__resend}>
            <Button
              loading={resendStatus === ResendStatus.Pending}
              disabled={resendDisabled}
              onClick={() => {
                void resend();
              }}
            >
              Отправить письмо ещё раз
            </Button>
            <p role="status" aria-live="polite">
              {resendStatus === ResendStatus.Idle || resendStatus === ResendStatus.Pending
                ? ''
                : resendMessages[resendStatus]}
            </p>
          </div>
        )}
        {failed && !isLoggedIn && (
          <p className={styles.verify_email__hint}>
            Войдите в аккаунт, чтобы запросить новое письмо. <Link to={routes.signIn}>Войти</Link>
          </p>
        )}
        {status === VerifyStatus.Success && (
          <Link className={styles.verify_email__link} to={routes.listings}>
            Перейти к объявлениям
          </Link>
        )}
      </Surface>
    </main>
  );
}
