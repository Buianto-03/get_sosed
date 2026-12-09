import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@app/store/hooks';
import authService from '@entities/session/api/authService';
import { getAuthErrorInfo, isTooManyRequests } from '@entities/session/api/authErrors';
import { ResendStatus, resendMessages } from '@entities/session/model/authModel';
import { selectIsLoggedIn } from '@entities/session/model/authSelectors';
import { refreshSessionThunk } from '@entities/session/model/authThunk';
import { useResendVerification } from '@entities/session/model/useResendVerification';
import { routes } from '@shared/config/routes';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import { Button } from '@shared/ui/button/Button';
import { Heading, HeadingLevel, HeadingSize } from '@shared/ui/heading/Heading';
import { Surface, SurfacePadding } from '@shared/ui/surface/Surface';
import { VerifyStatus, verifyFailureMessages } from './helper';
import styles from './VerifyEmailRoute.module.scss';

export default function VerifyEmailRoute(): JSX.Element {
  const dispatch = useAppDispatch();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const isLoggedIn = useAppSelector(selectIsLoggedIn);
  const [status, setStatus] = useState(token ? VerifyStatus.Pending : VerifyStatus.Invalid);
  const started = useRef(false);
  const isLoggedInRef = useRef(isLoggedIn);
  isLoggedInRef.current = isLoggedIn;
  const { status: resendStatus, resend } = useResendVerification();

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
        if (isLoggedInRef.current) {
          void dispatch(refreshSessionThunk());
        }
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
  }, [dispatch, token]);

  const failed = status !== VerifyStatus.Pending && status !== VerifyStatus.Success;
  const resendDisabled =
    resendStatus === ResendStatus.Pending || resendStatus === ResendStatus.Sent;

  return (
    <main className={styles.verify_email}>
      <Surface padding={SurfacePadding.None} className={styles.verify_email__surface}>
        <Heading level={HeadingLevel.H1} size={HeadingSize.Xl}>
          Подтверждение email
        </Heading>
        <div className={styles.verify_email__status} aria-live="polite">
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
            Войдите в аккаунт, чтобы запросить новое письмо.{' '}
            <Link to={routes.signIn}>Войти</Link>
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
