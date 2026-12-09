export interface ChangePasswordValues {
  currentPassword: string;
  newPassword: string;
  repeatPassword: string;
}

export type ChangePasswordErrors = Partial<Record<keyof ChangePasswordValues, string>>;

export const emptyValues: ChangePasswordValues = {
  currentPassword: '',
  newPassword: '',
  repeatPassword: '',
};

export const INVALID_NEW_PASSWORD_MESSAGE =
  'Пароль должен содержать от 9 до 72 символов и хотя бы одну цифру.';

export function isValidNewPassword(password: string): boolean {
  return password.length >= 9 && password.length <= 72 && /\d/.test(password);
}

export function focusField(id: string): void {
  document.getElementById(id)?.focus();
}

export function firstInvalidId(errors: ChangePasswordErrors): string {
  if (errors.currentPassword) {
    return 'change-password-current';
  }
  return errors.newPassword ? 'change-password-new' : 'change-password-repeat';
}

export function validateChangePassword(values: ChangePasswordValues): ChangePasswordErrors {
  const errors: ChangePasswordErrors = {};
  if (!values.currentPassword) {
    errors.currentPassword = 'Введите текущий пароль.';
  }
  if (!isValidNewPassword(values.newPassword)) {
    errors.newPassword = INVALID_NEW_PASSWORD_MESSAGE;
  }
  if (values.repeatPassword !== values.newPassword) {
    errors.repeatPassword = 'Пароли не совпадают.';
  }
  return errors;
}
