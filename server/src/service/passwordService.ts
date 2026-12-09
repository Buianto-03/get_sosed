import type { Transaction } from 'sequelize';
import bcrypt = require('bcrypt');

import db = require('../../db/models');

const { User } = db;

const minPasswordLength = 9;
// bcrypt ignores input beyond 72 bytes.
const maxPasswordLength = 72;

class PasswordService {
  constructor(
    private readonly user: typeof db.User,
    private readonly bcryptModule: Pick<typeof bcrypt, 'hash'>,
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

  // Single place where an existing user's password changes (reset and,
  // later, password change). Session revocation belongs here as well.
  async updatePassword(
    userId: number,
    hashpass: string,
    transaction: Transaction,
    { markEmailVerified = false }: { markEmailVerified?: boolean } = {},
  ) {
    const user = await this.user.findByPk(userId, {
      attributes: ['id', 'emailVerifiedAt'],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!user) {
      return false;
    }
    const values: { hashpass: string; emailVerifiedAt?: Date } = { hashpass };
    if (markEmailVerified && !user.emailVerifiedAt) {
      values.emailVerifiedAt = new Date();
    }
    await user.update(values, { transaction });
    return true;
  }
}

export = new PasswordService(User, bcrypt);
