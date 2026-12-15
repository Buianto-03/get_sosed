export interface ResetErrors {
  password?: string;
  confirmPassword?: string;
}

export const resetMessages = {
  invalidToken: 'Ссылка недействительна или устарела. Запросите новую.',
  invalidPassword: 'Пароль должен быть от 9 до 72 символов и содержать цифру.',
  rateLimited: 'Слишком много попыток. Подождите немного и повторите.',
  failed: 'Не удалось сменить пароль. Проверьте соединение и повторите попытку.',
};

export function validateReset(password: string, confirmPassword: string): ResetErrors {
  const errors: ResetErrors = {};
  if (password.length < 9 || password.length > 72 || !/\d/.test(password)) {
    errors.password = resetMessages.invalidPassword;
  }
  if (password !== confirmPassword) {
    errors.confirmPassword = 'Пароли не совпадают.';
  }
  return errors;
}
