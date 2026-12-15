import React, { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import authService from '@entities/session/api/authService';
import { getAuthErrorInfo, isTooManyRequests } from '@entities/session/api/authErrors';
import { routes } from '@shared/config/routes';
import { useFormFeedback } from '@shared/lib/forms/use-form-feedback';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import { Button, ButtonType } from '@shared/ui/button/Button';
import { Heading, HeadingLevel, HeadingSize } from '@shared/ui/heading/Heading';
import { Input, InputType } from '@shared/ui/input/Input';
import { Surface, SurfacePadding } from '@shared/ui/surface/Surface';
import { forgotMessages, validateForgotEmail } from './helper';
import styles from './ForgotPasswordRoute.module.scss';

export default function ForgotPasswordRoute(): JSX.Element {
  const id = useId();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const { formRef, requestFeedbackFocus } = useFormFeedback(loading);

  const submit = async (): Promise<void> => {
    if (submitting.current) {
      return;
    }
    const validation = validateForgotEmail(email);
    setEmailError(validation);
    setError('');
    if (validation) {
      return;
    }
    submitting.current = true;
    setLoading(true);
    try {
      await authService.requestPasswordReset(email.trim());
      setSent(true);
    } catch (failure) {
      setError(isTooManyRequests(getAuthErrorInfo(failure)) ? forgotMessages.rateLimited : forgotMessages.failed);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <main className={styles.forgot_password}>
      <Surface padding={SurfacePadding.None} className={styles.forgot_password__surface}>
        <form
          ref={formRef}
          className={styles.forgot_password__form}
          aria-busy={loading || undefined}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            requestFeedbackFocus();
            void submit();
          }}
        >
          <div>
            <Heading level={HeadingLevel.H1} size={HeadingSize.Xl}>
              Восстановление пароля
            </Heading>
            <p className={styles.forgot_password__intro}>
              Укажите email аккаунта, и мы пришлём ссылку для нового пароля.
            </p>
          </div>
          <Input
            id={`${id}-email`}
            label="Email"
            required
            type={InputType.Email}
            autoComplete="email"
            placeholder="Введите ваш email"
            value={email}
            error={emailError}
            disabled={loading}
            onChange={(event) => setEmail(event.target.value)}
          />
          {sent && <Alert variant={AlertVariant.Success}>{forgotMessages.sent}</Alert>}
          {error && <Alert variant={AlertVariant.Error}>{error}</Alert>}
          <Button type={ButtonType.Submit} loading={loading}>
            Отправить ссылку
          </Button>
          <Link className={styles.forgot_password__back} to={routes.signIn}>
            Вернуться ко входу
          </Link>
        </form>
      </Surface>
    </main>
  );
}
