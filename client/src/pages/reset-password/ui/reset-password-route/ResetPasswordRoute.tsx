import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAppDispatch } from '@app/store/hooks';
import authService from '@entities/session/api/authService';
import { getAuthErrorInfo, isTooManyRequests } from '@entities/session/api/authErrors';
import { PASSWORD_RESET_NOTICE } from '@entities/session/model/authModel';
import { clearAuth } from '@entities/session/model/authSlice';
import { routes } from '@shared/config/routes';
import { useFocusWhen } from '@shared/lib/focus/use-focus-when';
import { useFormFeedback } from '@shared/lib/forms/use-form-feedback';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import { Button, ButtonType } from '@shared/ui/button/Button';
import { Heading, HeadingLevel, HeadingSize } from '@shared/ui/heading/Heading';
import { Input, InputType } from '@shared/ui/input/Input';
import { Surface, SurfacePadding } from '@shared/ui/surface/Surface';
import { resetMessages, validateReset, type ResetErrors } from './helper';
import styles from './ResetPasswordRoute.module.scss';

export default function ResetPasswordRoute(): JSX.Element {
  const id = useId();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  // Read once: the token is removed from the address bar right after mount.
  const [token] = useState(() => params.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<ResetErrors>({});
  const [error, setError] = useState('');
  const [invalidToken, setInvalidToken] = useState(!token);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const { formRef, requestFeedbackFocus } = useFormFeedback(loading);
  const invalidRef = useFocusWhen<HTMLDivElement>(invalidToken);

  useEffect(() => {
    if (params.has('token')) {
      navigate(pathname, { replace: true });
    }
  }, [navigate, params, pathname]);

  const submit = async (): Promise<void> => {
    if (submitting.current) {
      return;
    }
    const nextErrors = validateReset(password, confirmPassword);
    setErrors(nextErrors);
    setError('');
    if (Object.keys(nextErrors).length) {
      return;
    }
    submitting.current = true;
    setLoading(true);
    try {
      await authService.resetPassword({ token, password });
      // The server revoked every session; drop the stale one so sign-in is reachable.
      dispatch(clearAuth());
      navigate(routes.signIn, { replace: true, state: { notice: PASSWORD_RESET_NOTICE } });
    } catch (failure) {
      const info = getAuthErrorInfo(failure);
      if (info.code === 'INVALID_TOKEN') {
        setInvalidToken(true);
      } else if (info.code === 'INVALID_PASSWORD') {
        setErrors({ password: resetMessages.invalidPassword });
      } else if (isTooManyRequests(info)) {
        setError(resetMessages.rateLimited);
      } else {
        setError(resetMessages.failed);
      }
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  if (invalidToken) {
    return (
      <main className={styles.reset_password}>
        <Surface padding={SurfacePadding.None} className={styles.reset_password__surface}>
          <div className={styles.reset_password__form}>
            <Heading level={HeadingLevel.H1} size={HeadingSize.Xl}>
              Смена пароля
            </Heading>
            <div ref={invalidRef} tabIndex={-1} className={styles.reset_password__result}>
              <Alert variant={AlertVariant.Error}>{resetMessages.invalidToken}</Alert>
            </div>
            <Link className={styles.reset_password__link} to={routes.forgotPassword}>
              Запросить новую ссылку
            </Link>
            <Link className={styles.reset_password__link} to={routes.signIn}>
              Вернуться ко входу
            </Link>
          </div>
        </Surface>
      </main>
    );
  }

  return (
    <main className={styles.reset_password}>
      <Surface padding={SurfacePadding.None} className={styles.reset_password__surface}>
        <form
          ref={formRef}
          className={styles.reset_password__form}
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
              Новый пароль
            </Heading>
            <p className={styles.reset_password__intro}>От 9 до 72 символов, минимум одна цифра.</p>
          </div>
          <Input
            id={`${id}-password`}
            label="Новый пароль"
            required
            type={InputType.Password}
            autoComplete="new-password"
            value={password}
            error={errors.password}
            disabled={loading}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Input
            id={`${id}-confirm`}
            label="Повторите пароль"
            required
            type={InputType.Password}
            autoComplete="new-password"
            value={confirmPassword}
            error={errors.confirmPassword}
            disabled={loading}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
          {error && <Alert variant={AlertVariant.Error}>{error}</Alert>}
          <Button type={ButtonType.Submit} loading={loading}>
            Сменить пароль
          </Button>
          <Link className={styles.reset_password__link} to={routes.signIn}>
            Вернуться ко входу
          </Link>
        </form>
      </Surface>
    </main>
  );
}
