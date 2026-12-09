import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch } from '@app/store/hooks';
import accountService from '@entities/session/api/accountService';
import {
  AccountErrorKind,
  classifyAccountError,
  tooManyRequestsMessage,
} from '@entities/session/api/accountError';
import { clearAuth } from '@entities/session/model/authSlice';
import { routes } from '@shared/config/routes';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import { Button, ButtonType, ButtonVariant } from '@shared/ui/button/Button';
import { Input, InputType } from '@shared/ui/input/Input';
import { Dialog, DialogSize } from '@shared/ui/overlay/Dialog';
import styles from './DeleteAccountSection.module.scss';

function focusPassword(): void {
  document.getElementById('delete-account-password')?.focus();
}

export function DeleteAccountSection(): JSX.Element {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [formError, setFormError] = useState('');
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  // Runs after the Dialog's own effect, which would otherwise focus the close button.
  useEffect(() => {
    if (open) {
      focusPassword();
    }
  }, [open]);

  const close = (): void => {
    if (submitting.current) {
      return;
    }
    setOpen(false);
    setPassword('');
    setFieldError('');
    setFormError('');
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (submitting.current) {
      return;
    }
    setFieldError('');
    setFormError('');
    if (!password) {
      setFieldError('Введите пароль для подтверждения.');
      focusPassword();
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      await accountService.deleteAccount(password);
    } catch (error) {
      const failure = classifyAccountError(error);
      if (failure.kind === AccountErrorKind.WrongPassword) {
        setFieldError('Неверный пароль');
        focusPassword();
      } else if (failure.kind === AccountErrorKind.TooManyRequests) {
        setFormError(tooManyRequestsMessage(failure.retryAfterSeconds));
      } else {
        setFormError('Не удалось удалить аккаунт. Попробуйте ещё раз.');
      }
      submitting.current = false;
      setPending(false);
      return;
    }
    dispatch(clearAuth());
    navigate(routes.home, { replace: true });
  };

  return (
    <div className={styles.delete_account}>
      <p className={styles.delete_account__text}>
        Аккаунт будет удалён вместе с вашими объявлениями, сообщениями и лайками. Это действие
        нельзя отменить.
      </p>
      <div>
        <Button variant={ButtonVariant.Secondary} onClick={() => setOpen(true)}>
          Удалить аккаунт
        </Button>
      </div>
      <Dialog open={open} onClose={close} title="Удалить аккаунт?" size={DialogSize.Sm}>
        <form
          className={styles.delete_account__form}
          noValidate
          aria-busy={pending}
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <p className={styles.delete_account__text}>
            Объявления, сообщения и лайки будут удалены безвозвратно. Для подтверждения введите
            пароль.
          </p>
          <Input
            id="delete-account-password"
            label="Пароль"
            type={InputType.Password}
            autoComplete="current-password"
            value={password}
            error={fieldError}
            readOnly={pending}
            onChange={(event) => setPassword(event.target.value)}
          />
          {formError && <Alert variant={AlertVariant.Error}>{formError}</Alert>}
          <div className={styles.delete_account__actions}>
            <Button variant={ButtonVariant.Text} disabled={pending} onClick={close}>
              Отмена
            </Button>
            <Button type={ButtonType.Submit} loading={pending}>
              Удалить навсегда
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
