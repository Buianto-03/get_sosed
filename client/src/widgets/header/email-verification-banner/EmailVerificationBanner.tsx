import React, { useEffect, useState } from 'react';
import { useAppSelector } from '@app/store/hooks';
import {
  selectNeedsEmailVerification,
  selectUserStatus,
} from '@entities/session/model/authSelectors';
import { ResendStatus, resendMessages, UserStatus } from '@entities/session/model/authModel';
import { useResendVerification } from '@entities/session/model/use-resend-verification';
import { Button, ButtonSize, ButtonVariant } from '@shared/ui/button/Button';
import { readUnverifiedHint, writeUnverifiedHint } from './helper';
import styles from './EmailVerificationBanner.module.scss';

export function EmailVerificationBanner(): JSX.Element | null {
  const needsVerification = useAppSelector(selectNeedsEmailVerification);
  const userStatus = useAppSelector(selectUserStatus);
  const [hinted] = useState(readUnverifiedHint);
  const { status, resend } = useResendVerification();
  const restoring = userStatus === UserStatus.Pending;

  useEffect(() => {
    if (!restoring) {
      writeUnverifiedHint(needsVerification);
    }
  }, [restoring, needsVerification]);

  if (!needsVerification && !(restoring && hinted)) {
    return null;
  }

  const pending = status === ResendStatus.Pending;
  const sent = status === ResendStatus.Sent;
  const isError = status === ResendStatus.Error || status === ResendStatus.RateLimited;

  return (
    <section className={styles.email_banner} aria-label="Подтверждение email">
      <p className={styles.email_banner__text}>
        Подтвердите email: мы отправили письмо со ссылкой. Пока адрес не подтверждён, нельзя
        публиковать объявления и писать сообщения.
      </p>
      <div className={styles.email_banner__actions}>
        <Button
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Sm}
          loading={pending}
          disabled={sent || restoring}
          onClick={() => {
            void resend();
          }}
        >
          Отправить письмо ещё раз
        </Button>
      </div>
      <p
        className={
          isError
            ? `${styles.email_banner__status} ${styles.email_banner__status_error}`
            : styles.email_banner__status
        }
        role="status"
        aria-live="polite"
      >
        {status === ResendStatus.Idle || pending ? '' : resendMessages[status]}
      </p>
    </section>
  );
}
