export enum VerifyStatus {
  Pending = 'pending',
  Success = 'success',
  Invalid = 'invalid',
  RateLimited = 'rate-limited',
  Error = 'error',
}

export const verifyFailureMessages: Record<VerifyStatus, string> = {
  [VerifyStatus.Pending]: '',
  [VerifyStatus.Success]: '',
  [VerifyStatus.Invalid]: 'Ссылка недействительна или устарела. Запросите новое письмо.',
  [VerifyStatus.RateLimited]: 'Слишком много попыток. Подождите немного и откройте ссылку снова.',
  [VerifyStatus.Error]: 'Не удалось подтвердить email. Проверьте соединение и обновите страницу.',
};
