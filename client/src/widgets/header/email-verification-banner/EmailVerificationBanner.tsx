import React from 'react';
import { useAppSelector } from '@app/store/hooks';
import { selectNeedsEmailVerification } from '@entities/session/model/authSelectors';
import { ResendStatus, resendMessages } from '@entities/session/model/authModel';
import { useResendVerification } from '@entities/session/model/useResendVerification';
import { Button, ButtonSize, ButtonVariant } from '@shared/ui/button/Button';
import styles from './EmailVerificationBanner.module.scss';

export function EmailVerificationBanner(): JSX.Element | null {
  const needsVerification = useAppSelector(selectNeedsEmailVerification);
  const { status, resend } = useResendVerification();

  if (!needsVerification) {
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
          disabled={sent}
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
