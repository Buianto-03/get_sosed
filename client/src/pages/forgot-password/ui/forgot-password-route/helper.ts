export const forgotMessages = {
  sent: 'Если аккаунт с таким адресом есть, мы отправили на него письмо со ссылкой для смены пароля.',
  rateLimited: 'Слишком много запросов. Подождите немного и повторите.',
  failed: 'Не удалось отправить запрос. Проверьте соединение и повторите попытку.',
};

export function validateForgotEmail(email: string): string | undefined {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? undefined : 'Введите корректный email.';
}
