import React from 'react';
import { Button, ButtonSize, ButtonVariant } from '@shared/ui/button/Button';
import { ResendStatus, resendMessages } from '../../model/authModel';
import { useResendVerification } from '../../model/use-resend-verification';
import styles from './ResendVerification.module.scss';

// Inline "send the verification letter again" action for places that report
// EMAIL_NOT_VERIFIED, so the user does not have to find the header banner.
export function ResendVerification(): JSX.Element {
  const { status, resend } = useResendVerification();
  const pending = status === ResendStatus.Pending;
  const isError = status === ResendStatus.Error || status === ResendStatus.RateLimited;

  return (
    <div className={styles.resend_verification}>
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Sm}
        loading={pending}
        disabled={status === ResendStatus.Sent}
        onClick={() => {
          void resend();
        }}
      >
        Отправить письмо ещё раз
      </Button>
      <p
        className={
          isError
            ? `${styles.resend_verification__status} ${styles.resend_verification__status_error}`
            : styles.resend_verification__status
        }
        role="status"
        aria-live="polite"
      >
        {status === ResendStatus.Idle || pending ? '' : resendMessages[status]}
      </p>
    </div>
  );
}
