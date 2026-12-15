import type { SignUpValues } from '../sign-up-card/SignUpCard';

export type SignUpErrors = Partial<Record<keyof SignUpValues | 'terms' | 'consent', string>>;

export interface SignUpAgreements {
  terms: boolean;
  consent: boolean;
}

export const signUpFailureMessages: Record<string, string> = {
  CONSENT_REQUIRED:
    'Необходимо принять пользовательское соглашение и дать согласие на обработку персональных данных.',
  INVALID_SIGNUP_DATA: 'Проверьте имя, email и пароль: пароль от 9 символов и с цифрой.',
  TOO_MANY_REQUESTS: 'Слишком много попыток регистрации. Подождите немного и повторите.',
};

export function validateSignUp(
  values: SignUpValues,
  agreements: SignUpAgreements = { terms: true, consent: true },
): SignUpErrors {
  const errors: SignUpErrors = {};
  if (!agreements.terms) {
    errors.terms = 'Примите пользовательское соглашение, чтобы зарегистрироваться.';
  }
  if (!agreements.consent) {
    errors.consent = 'Дайте согласие на обработку персональных данных, чтобы зарегистрироваться.';
  }
  if (!values.name.trim()) {
    errors.name = 'Введите имя.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = 'Введите корректный email.';
  }
  if (values.password.length < 9 || !/\d/.test(values.password)) {
    errors.password = 'Не менее 9 символов и одна цифра.';
  }
  if (values.password !== values.confirmPassword) {
    errors.confirmPassword = 'Пароли не совпадают.';
  }
  return errors;
}
