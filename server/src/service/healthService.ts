import type { Sequelize } from 'sequelize';
import db = require('../../db/models');

class HealthService {
  constructor(private readonly sequelize: Pick<Sequelize, 'query'>) {}

  async isDatabaseAvailable() {
    try {
      await this.sequelize.query('SELECT 1');
      return true;
    } catch (error) {
      console.error('Health check failed:', error);
      return false;
    }
  }
}

export = new HealthService(db.sequelize);
