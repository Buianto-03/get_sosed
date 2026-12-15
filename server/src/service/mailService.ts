import nodemailer = require('nodemailer');
import type SMTPTransport = require('nodemailer/lib/smtp-transport');

interface MailTransport {
  sendMail(message: {
    from: string;
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<unknown>;
}

type CreateTransport = (options: SMTPTransport.Options) => MailTransport;

interface Letter {
  subject: string;
  text: string;
  html: string;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function greeting(name: string | null) {
  return name ? `Здравствуйте, ${name}!` : 'Здравствуйте!';
}

function buildLetter(
  name: string | null,
  subject: string,
  intro: string,
  action: string,
  link: string,
  outro: string,
): Letter {
  const text = [greeting(name), '', intro, '', link, '', outro, '', 'Get Sosed'].join('\n');
  const safeLink = escapeHtml(link);
  const html = [
    `<p>${escapeHtml(greeting(name))}</p>`,
    `<p>${escapeHtml(intro)}</p>`,
    `<p><a href="${safeLink}">${escapeHtml(action)}</a></p>`,
    `<p>Если кнопка не работает, скопируйте ссылку в браузер:<br>${safeLink}</p>`,
    `<p>${escapeHtml(outro)}</p>`,
    '<p>Get Sosed</p>',
  ].join('\n');
  return { subject, text, html };
}

function describeError(error: unknown) {
  if (!(error instanceof Error)) {
    return 'unknown error';
  }
  const { code, responseCode } = error as Error & {
    code?: unknown;
    responseCode?: unknown;
  };
  return [error.name, code, responseCode].filter(Boolean).join(' ');
}

// Sends transactional letters. Sending never throws: failures are logged
// without recipients' tokens so callers can respond as if the letter was sent.
class MailService {
  private transport: MailTransport | undefined;

  constructor(
    private readonly createTransport: CreateTransport,
    private readonly env: NodeJS.ProcessEnv,
  ) {}

  getTransport() {
    if (!this.transport) {
      const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS } =
        this.env;
      const secure = SMTP_SECURE === 'true';
      this.transport = this.createTransport({
        host: SMTP_HOST as string,
        port: SMTP_PORT ? Number(SMTP_PORT) : undefined,
        secure,
        // Never send credentials over a connection that was not upgraded:
        // without implicit TLS, fail instead of falling back to plaintext.
        requireTLS: !secure && Boolean(SMTP_USER),
        auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      });
    }
    return this.transport;
  }

  buildLink(path: string, token: string) {
    const publicUrl = this.env.PUBLIC_URL as string;
    return `${publicUrl.replace(/\/+$/, '')}${path}?token=${encodeURIComponent(token)}`;
  }

  getMissingSetting() {
    return ['PUBLIC_URL', 'SMTP_HOST', 'SMTP_FROM'].find(
      (name) => !this.env[name],
    );
  }

  async deliver(kind: string, to: string, createLetter: () => Letter) {
    const missingSetting = this.getMissingSetting();
    if (missingSetting) {
      console.error(
        `Cannot send ${kind} email: ${missingSetting} is not configured`,
      );
      return;
    }
    try {
      const letter = createLetter();
      await this.getTransport().sendMail({
        from: this.env.SMTP_FROM as string,
        to,
        ...letter,
      });
    } catch (error) {
      // The error object may reference the letter body, so log only its kind.
      console.error(`Cannot send ${kind} email:`, describeError(error));
    }
  }

  sendVerificationEmail(to: string, name: string | null, token: string) {
    return this.deliver('verification', to, () =>
      buildLetter(
        name,
        'Подтвердите email',
        'Чтобы подтвердить адрес электронной почты, перейдите по ссылке. Ссылка действует 24 часа.',
        'Подтвердить email',
        this.buildLink('/verify-email', token),
        'Если вы не регистрировались, просто проигнорируйте это письмо.',
      ),
    );
  }

  sendPasswordResetEmail(to: string, name: string | null, token: string) {
    return this.deliver('password reset', to, () =>
      buildLetter(
        name,
        'Сброс пароля',
        'Чтобы задать новый пароль, перейдите по ссылке. Ссылка действует 1 час.',
        'Задать новый пароль',
        this.buildLink('/reset-password', token),
        'Если вы не запрашивали сброс пароля, просто проигнорируйте это письмо — пароль останется прежним.',
      ),
    );
  }
}

export = new MailService(
  (options) => nodemailer.createTransport(options),
  process.env,
);
