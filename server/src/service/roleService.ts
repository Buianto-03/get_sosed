import type { Transaction } from 'sequelize';

import db = require('../../db/models');

class RoleService {
  constructor(
    private readonly user: typeof db.User,
    private readonly role: typeof db.Role,
  ) {}

  // The role is always read from the database, never from the token.
  async isAdmin(userId: number, transaction?: Transaction) {
    const found = await this.user.findByPk(userId, {
      attributes: ['id'],
      include: [{ model: this.role, attributes: ['name'] }],
      transaction,
    });
    return found?.Role?.name === 'Admin';
  }
}

export = RoleService;
