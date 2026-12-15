import React, { useId } from 'react';
import { Link } from 'react-router-dom';
import { routes } from '@shared/config/routes';
import { useFormFeedback } from '@shared/lib/forms/use-form-feedback';
import { Checkbox } from '@shared/ui/selection/checkbox/Checkbox';
import { Button, ButtonType, ButtonVariant } from '@shared/ui/button/Button';
import { Alert, type AlertVariant } from '@shared/ui/feedback/Alert';
import { Heading, HeadingLevel, HeadingSize } from '@shared/ui/heading/Heading';
import { Input, InputType } from '@shared/ui/input/Input';
import { Surface, SurfacePadding } from '@shared/ui/surface/Surface';
import styles from './SignUpCard.module.scss';

export interface SignUpValues {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface SignUpFeedback {
  message: string;
  variant: AlertVariant;
}

interface SignUpCardProps {
  values: SignUpValues;
  errors?: Partial<Record<keyof SignUpValues, string>>;
  feedback?: SignUpFeedback;
  loading?: boolean;
  terms: boolean;
  termsError?: string;
  consent: boolean;
  consentError?: string;
  onChange: (field: keyof SignUpValues, value: string) => void;
  onTermsChange: (terms: boolean) => void;
  onConsentChange: (consent: boolean) => void;
  onSubmit: () => void;
  onSignIn: () => void;
  onBrowseListings: () => void;
}

export function SignUpCard({
  values,
  errors = {},
  feedback,
  loading = false,
  terms,
  termsError,
  consent,
  consentError,
  onChange,
  onTermsChange,
  onConsentChange,
  onSubmit,
  onSignIn,
  onBrowseListings,
}: SignUpCardProps): JSX.Element {
  const id = useId();
  const { formRef, requestFeedbackFocus } = useFormFeedback(loading);

  return (
    <div className={styles.signUpCard}>
      <Surface padding={SurfacePadding.None} className={styles.signUpCard__surface}>
        <form
          ref={formRef}
          className={styles.signUpCard__form}
          aria-busy={loading || undefined}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            requestFeedbackFocus();
            onSubmit();
          }}
        >
          <div className={styles.signUpCard__intro}>
            <Heading level={HeadingLevel.H1} size={HeadingSize.Xl}>
              Регистрация
            </Heading>
            <p>Создайте профиль, чтобы общаться и размещать объявления.</p>
          </div>
          <Input
            id={`${id}-name`}
            label="Имя"
            required
            autoComplete="name"
            placeholder="Как вас зовут"
            value={values.name}
            error={errors.name}
            disabled={loading}
            onChange={(event) => onChange('name', event.target.value)}
          />
          <Input
            id={`${id}-email`}
            label="Email"
            required
            type={InputType.Email}
            autoComplete="email"
            placeholder="Введите ваш email"
            value={values.email}
            error={errors.email}
            disabled={loading}
            onChange={(event) => onChange('email', event.target.value)}
          />
          <Input
            id={`${id}-password`}
            label="Пароль"
            required
            type={InputType.Password}
            autoComplete="new-password"
            placeholder="Придумайте пароль"
            value={values.password}
            error={errors.password}
            disabled={loading}
            onChange={(event) => onChange('password', event.target.value)}
          />
          <Input
            id={`${id}-confirm-password`}
            label="Повторите пароль"
            required
            type={InputType.Password}
            autoComplete="new-password"
            placeholder="Повторите пароль"
            value={values.confirmPassword}
            error={errors.confirmPassword}
            disabled={loading}
            onChange={(event) => onChange('confirmPassword', event.target.value)}
          />
          <div>
            <Checkbox
              id={`${id}-terms`}
              label="Принимаю пользовательское соглашение"
              required
              checked={terms}
              error={termsError}
              disabled={loading}
              aria-describedby={`${id}-terms-links`}
              onChange={(event) => onTermsChange(event.target.checked)}
            />
            <p id={`${id}-terms-links`} className={styles.signUpCard__consentLinks}>
              Читать:{' '}
              <Link to={routes.terms} target="_blank" rel="noopener noreferrer">
                Пользовательское соглашение
              </Link>
            </p>
          </div>
          <div>
            <Checkbox
              id={`${id}-consent`}
              label="Даю согласие на обработку персональных данных"
              required
              checked={consent}
              error={consentError}
              disabled={loading}
              aria-describedby={`${id}-consent-links`}
              onChange={(event) => onConsentChange(event.target.checked)}
            />
            <p id={`${id}-consent-links`} className={styles.signUpCard__consentLinks}>
              Читать:{' '}
              <Link to={routes.consent} target="_blank" rel="noopener noreferrer">
                Согласие на обработку персональных данных
              </Link>
              {' · '}
              <Link to={routes.privacy} target="_blank" rel="noopener noreferrer">
                Политика обработки персональных данных
              </Link>
            </p>
          </div>
          {feedback && <Alert variant={feedback.variant}>{feedback.message}</Alert>}
          <Button className={styles.signUpCard__submit} type={ButtonType.Submit} loading={loading}>
            Зарегистрироваться
          </Button>
          <p className={styles.signUpCard__signIn}>
            Уже есть аккаунт?{' '}
            <Button variant={ButtonVariant.Text} onClick={onSignIn}>
              Войти
            </Button>
          </p>
          <Button
            className={styles.signUpCard__browse}
            variant={ButtonVariant.Text}
            onClick={onBrowseListings}
          >
            Смотреть объявления без входа
          </Button>
        </form>
      </Surface>
    </div>
  );
}
