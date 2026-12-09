import type { Sequelize } from 'sequelize';
import db = require('../../db/models');

class HealthService {
  constructor(private readonly sequelize: Pick<Sequelize, 'query'>) {}

  async checkDatabase() {
    await this.sequelize.query('SELECT 1');
  }
}

const healthService = new HealthService(db.sequelize);

export = healthService;
