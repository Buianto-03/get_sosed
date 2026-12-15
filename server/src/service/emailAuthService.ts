import db = require('../../db/models');
import AppError = require('../utils/appError');
import emailTokenServiceInstance = require('./emailTokenService');
import mailServiceInstance = require('./mailService');
import passwordServiceInstance = require('./passwordService');

const { sequelize, User } = db;

interface MailRecipient {
  id: number;
  email: string | null;
  name: string | null;
}

const invalidToken = () =>
  new AppError(400, 'INVALID_TOKEN', 'Invalid or expired token');

function normalizeEmail(email: unknown) {
  if (typeof email !== 'string') {
    return null;
  }
  const normalized = email.trim().toLowerCase();
  return normalized && normalized.length <= 255 ? normalized : null;
}

class EmailAuthService {
  constructor(
    private readonly sequelize: typeof db.sequelize,
    private readonly user: typeof db.User,
    private readonly emailTokenService: typeof emailTokenServiceInstance,
    private readonly mailService: typeof mailServiceInstance,
    private readonly passwordService: typeof passwordServiceInstance,
  ) {}

  // Letters are sent in the background so a slow SMTP server never delays
  // or fails the response. The mail service logs its own delivery failures;
  // this only guards against unexpected rejections and never logs the token.
  dispatchLetter(letter: Promise<void>) {
    void letter.catch((error: unknown) => {
      console.error(
        'Cannot send email:',
        error instanceof Error ? error.name : 'unknown error',
      );
    });
  }

  // Issues a verification token (after the account is committed) and starts
  // sending the letter.
  async sendVerification(recipient: MailRecipient) {
    if (!recipient.email) {
      return;
    }
    const token = await this.sequelize.transaction((transaction) =>
      this.emailTokenService.issue(recipient.id, 'verify', transaction),
    );
    this.dispatchLetter(
      this.mailService.sendVerificationEmail(
        recipient.email,
        recipient.name,
        token,
      ),
    );
  }

  async verifyEmail(token: unknown) {
    await this.sequelize.transaction(async (transaction) => {
      const userId = await this.emailTokenService.consume(
        token,
        'verify',
        transaction,
      );
      if (userId === null) {
        throw invalidToken();
      }
      // Idempotent per user: an already verified date is kept.
      await this.user.update(
        { emailVerifiedAt: new Date() },
        { where: { id: userId, emailVerifiedAt: null }, transaction },
      );
    });
    return { verified: true as const };
  }

  async resendVerification(userId: number) {
    const found = await this.user.findByPk(userId, {
      attributes: ['id', 'name', 'email', 'emailVerifiedAt'],
    });
    if (!found) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }
    if (found.emailVerifiedAt) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_VERIFIED',
        'Email is already verified',
      );
    }
    await this.sendVerification(found);
    return { sent: true as const };
  }

  async issuePasswordReset(recipient: MailRecipient) {
    if (!recipient.email) {
      return;
    }
    const token = await this.sequelize.transaction((transaction) =>
      this.emailTokenService.issue(recipient.id, 'reset', transaction),
    );
    this.dispatchLetter(
      this.mailService.sendPasswordResetEmail(
        recipient.email,
        recipient.name,
        token,
      ),
    );
  }

  // Responds identically for known and unknown emails. Token issuance and
  // sending run after the response so their duration cannot reveal whether
  // the address exists; unknown addresses still generate and hash a token.
  async forgotPassword(email: unknown) {
    const normalized = normalizeEmail(email);
    const found = normalized
      ? await this.user.findOne({
          where: { email: normalized },
          attributes: ['id', 'name', 'email'],
        })
      : null;
    if (found) {
      void this.issuePasswordReset(found).catch((error: unknown) => {
        console.error('Cannot issue password reset token:', error);
      });
    } else {
      this.emailTokenService.hashToken(this.emailTokenService.createRawToken());
    }
    return { sent: true as const };
  }

  async resetPassword(token: unknown, password: unknown) {
    if (!this.emailTokenService.isWellFormed(token)) {
      throw invalidToken();
    }
    if (!this.passwordService.isValidPassword(password)) {
      throw new AppError(
        400,
        'INVALID_PASSWORD',
        this.passwordService.invalidPasswordMessage(password),
      );
    }
    const hashpass = await this.passwordService.hashPassword(password);
    await this.sequelize.transaction(async (transaction) => {
      const userId = await this.emailTokenService.consume(
        token,
        'reset',
        transaction,
      );
      if (userId === null) {
        throw invalidToken();
      }
      const tokenVersion = await this.passwordService.updatePassword(
        userId,
        hashpass,
        transaction,
        { markEmailVerified: true },
      );
      if (tokenVersion === null) {
        throw invalidToken();
      }
    });
  }
}

export = new EmailAuthService(
  sequelize,
  User,
  emailTokenServiceInstance,
  mailServiceInstance,
  passwordServiceInstance,
);
