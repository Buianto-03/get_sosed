import React, { useRef, useState } from 'react';
import { useAppDispatch } from '@app/store/hooks';
import accountService from '@entities/session/api/accountService';
import {
  AccountErrorKind,
  classifyAccountError,
  tooManyRequestsMessage,
} from '@entities/session/api/accountError';
import { setSession } from '@entities/session/model/authSlice';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import { Button, ButtonType } from '@shared/ui/button/Button';
import { Input, InputType } from '@shared/ui/input/Input';
import {
  INVALID_NEW_PASSWORD_MESSAGE,
  emptyValues,
  firstInvalidId,
  focusField,
  validateChangePassword,
  type ChangePasswordErrors,
  type ChangePasswordValues,
} from './helper';
import styles from './ChangePasswordForm.module.scss';

export function ChangePasswordForm(): JSX.Element {
  const dispatch = useAppDispatch();
  const [values, setValues] = useState<ChangePasswordValues>(emptyValues);
  const [errors, setErrors] = useState<ChangePasswordErrors>({});
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState(false);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  const change = (field: keyof ChangePasswordValues, value: string): void => {
    setValues((current) => ({ ...current, [field]: value }));
    setSuccess(false);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (submitting.current) {
      return;
    }
    const validation = validateChangePassword(values);
    setErrors(validation);
    setFormError('');
    setSuccess(false);
    if (Object.keys(validation).length > 0) {
      focusField(firstInvalidId(validation));
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      const session = await accountService.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      dispatch(setSession(session));
      setValues(emptyValues);
      setSuccess(true);
    } catch (error) {
      const failure = classifyAccountError(error);
      if (failure.kind === AccountErrorKind.WrongPassword) {
        setErrors({ currentPassword: 'Неверный текущий пароль' });
        focusField('change-password-current');
      } else if (failure.kind === AccountErrorKind.InvalidPassword) {
        setErrors({ newPassword: INVALID_NEW_PASSWORD_MESSAGE });
        focusField('change-password-new');
      } else if (failure.kind === AccountErrorKind.TooManyRequests) {
        setFormError(tooManyRequestsMessage(failure.retryAfterSeconds));
      } else {
        setFormError('Не удалось изменить пароль. Попробуйте ещё раз.');
      }
    } finally {
      submitting.current = false;
      setPending(false);
    }
  };

  return (
    <form
      className={styles.change_password}
      noValidate
      aria-busy={pending}
      onSubmit={(event) => {
        void submit(event);
      }}
    >
      <Input
        id="change-password-current"
        label="Текущий пароль"
        type={InputType.Password}
        autoComplete="current-password"
        value={values.currentPassword}
        error={errors.currentPassword}
        readOnly={pending}
        onChange={(event) => change('currentPassword', event.target.value)}
      />
      <Input
        id="change-password-new"
        label="Новый пароль"
        type={InputType.Password}
        autoComplete="new-password"
        hint="От 9 до 72 символов, хотя бы одна цифра."
        value={values.newPassword}
        error={errors.newPassword}
        readOnly={pending}
        onChange={(event) => change('newPassword', event.target.value)}
      />
      <Input
        id="change-password-repeat"
        label="Повторите новый пароль"
        type={InputType.Password}
        autoComplete="new-password"
        value={values.repeatPassword}
        error={errors.repeatPassword}
        readOnly={pending}
        onChange={(event) => change('repeatPassword', event.target.value)}
      />
      {formError && <Alert variant={AlertVariant.Error}>{formError}</Alert>}
      {success && <Alert variant={AlertVariant.Success}>Пароль изменён.</Alert>}
      <div className={styles.change_password__actions}>
        <Button type={ButtonType.Submit} loading={pending}>
          Изменить пароль
        </Button>
      </div>
    </form>
  );
}
