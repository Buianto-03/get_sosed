import type { Sequelize } from 'sequelize';

class HealthService {
  constructor(private readonly sequelize: Pick<Sequelize, 'query'>) {}

  async checkDatabase() {
    await this.sequelize.query('SELECT 1');
  }
}

export = HealthService;
