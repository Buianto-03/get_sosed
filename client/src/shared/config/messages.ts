export const EMAIL_NOT_VERIFIED_CODE = 'EMAIL_NOT_VERIFIED';

const RESEND_HINT = 'нажмите «Отправить письмо ещё раз» в баннере вверху страницы.';

export const emailNotVerifiedMessages = {
  chat: `Подтвердите email, чтобы писать сообщения: ${RESEND_HINT}`,
  publish: `Подтвердите email, чтобы публиковать объявления: ${RESEND_HINT}`,
  // Shown next to an inline resend button, so it does not point at the banner.
  publishWithAction:
    'Подтвердите email, чтобы публиковать объявления: перейдите по ссылке из письма. Если письма нет, отправьте его ещё раз.',
};
