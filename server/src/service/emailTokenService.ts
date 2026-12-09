import type { Transaction } from 'sequelize';
import { Op } from 'sequelize';
import crypto = require('crypto');

import db = require('../../db/models');

const { EmailToken } = db;

type EmailTokenPurpose = 'verify' | 'reset';

const tokenTtlMs: Record<EmailTokenPurpose, number> = {
  verify: 24 * 60 * 60 * 1000,
  reset: 60 * 60 * 1000,
};

// 32 random bytes encoded as base64url without padding.
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

class EmailTokenService {
  constructor(
    private readonly emailToken: typeof db.EmailToken,
    private readonly cryptoModule: typeof crypto,
    private readonly now: () => Date = () => new Date(),
  ) {}

  createRawToken() {
    return this.cryptoModule.randomBytes(32).toString('base64url');
  }

  hashToken(token: string) {
    return this.cryptoModule.createHash('sha256').update(token).digest('hex');
  }

  isWellFormed(token: unknown): token is string {
    return typeof token === 'string' && tokenPattern.test(token);
  }

  // Returns the raw token for the letter; only its SHA-256 hash is stored.
  async issue(
    userId: number,
    purpose: EmailTokenPurpose,
    transaction: Transaction,
  ) {
    const now = this.now();
    await this.emailToken.update(
      { usedAt: now },
      { where: { userId, purpose, usedAt: null }, transaction },
    );
    const token = this.createRawToken();
    await this.emailToken.create(
      {
        userId,
        purpose,
        tokenHash: this.hashToken(token),
        expiresAt: new Date(now.getTime() + tokenTtlMs[purpose]),
      },
      { transaction },
    );
    return token;
  }

  // Marks the token used in one conditional UPDATE so concurrent requests
  // with the same token succeed at most once. Returns the owner or null.
  async consume(
    token: unknown,
    purpose: EmailTokenPurpose,
    transaction: Transaction,
  ) {
    if (!this.isWellFormed(token)) {
      return null;
    }
    const now = this.now();
    const [affectedCount, rows] = await this.emailToken.update(
      { usedAt: now },
      {
        where: {
          tokenHash: this.hashToken(token),
          purpose,
          usedAt: null,
          expiresAt: { [Op.gt]: now },
        },
        returning: true,
        transaction,
      },
    );
    if (affectedCount !== 1 || !rows[0]) {
      return null;
    }
    return rows[0].userId;
  }
}

export = new EmailTokenService(EmailToken, crypto);
