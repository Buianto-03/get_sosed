import type { Request, Response } from 'express';
import errorDetails = require('../utils/errorDetails');

import healthServiceInstance = require('../service/healthService');

class HealthController {
  constructor(private readonly healthService: typeof healthServiceInstance) {}

  getHealth = async (req: Request, res: Response) => {
    try {
      await this.healthService.checkDatabase();
      return res.status(200).json({ status: 'ok' });
    } catch (error) {
      console.error('Health check failed:', errorDetails(error).message);
      return res.status(503).json({ status: 'unavailable' });
    }
  };
}

const healthController = new HealthController(healthServiceInstance);

export = healthController;
