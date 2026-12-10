import type { Transaction } from 'sequelize';
import bcrypt = require('bcrypt');

import db = require('../../db/models');
import sessionServiceInstance = require('./sessionService');

const { User } = db;

const minPasswordLength = 9;
// bcrypt ignores input beyond 72 bytes.
const maxPasswordLength = 72;

class PasswordService {
  constructor(
    private readonly user: typeof db.User,
    private readonly bcryptModule: Pick<typeof bcrypt, 'hash' | 'compare'>,
    private readonly sessionService: Pick<
      typeof sessionServiceInstance,
      'notifySessionsRevoked'
    >,
  ) {}

  isValidPassword(password: unknown): password is string {
    return (
      typeof password === 'string' &&
      password.length >= minPasswordLength &&
      password.length <= maxPasswordLength &&
      /\d/.test(password)
    );
  }

  hashPassword(password: string) {
    return this.bcryptModule.hash(password, 10);
  }

  async verifyPassword(password: unknown, hashpass: string | null) {
    if (typeof password !== 'string' || !password || !hashpass) {
      return false;
    }
    return this.bcryptModule.compare(password, hashpass);
  }

  // Single place where an existing user's password changes (reset and
  // change). Bumps the session version so every token issued before stops
  // working, and by default ends open WebSocket sessions after commit. A caller
  // that hands the current client a new session passes notifyAfterCommit:
  // false and ends them itself once that client has the new cookie. Returns
  // the new version, or null when the user does not exist.
  async updatePassword(
    userId: number,
    hashpass: string,
    transaction: Transaction,
    {
      markEmailVerified = false,
      notifyAfterCommit = true,
    }: { markEmailVerified?: boolean; notifyAfterCommit?: boolean } = {},
  ) {
    const user = await this.user.findByPk(userId, {
      attributes: ['id', 'emailVerifiedAt', 'tokenVersion'],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!user) {
      return null;
    }
    const tokenVersion = user.tokenVersion + 1;
    const values: {
      hashpass: string;
      tokenVersion: number;
      emailVerifiedAt?: Date;
    } = { hashpass, tokenVersion };
    if (markEmailVerified && !user.emailVerifiedAt) {
      values.emailVerifiedAt = new Date();
    }
    await user.update(values, { transaction });
    if (notifyAfterCommit) {
      transaction.afterCommit(() => {
        this.sessionService.notifySessionsRevoked(userId, tokenVersion);
      });
    }
    return tokenVersion;
  }
}

export = new PasswordService(User, bcrypt, sessionServiceInstance);
