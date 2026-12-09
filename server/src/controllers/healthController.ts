import type { Request, Response } from 'express';
import healthServiceInstance = require('../service/healthService');

class HealthController {
  constructor(private readonly healthService: typeof healthServiceInstance) {}

  getHealth = async (req: Request, res: Response) => {
    const available = await this.healthService.isDatabaseAvailable();
    if (available) {
      res.status(200).json({ status: 'ok' });
      return;
    }
    res.status(503).json({ status: 'unavailable' });
  };
}

export = new HealthController(healthServiceInstance);
