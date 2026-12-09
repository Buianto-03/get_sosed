import type { Request, Response } from 'express';
import type HealthService = require('../service/healthService');

class HealthController {
  constructor(private readonly service: HealthService) {}

  getHealth = async (req: Request, res: Response) => {
    const available = await this.service.isDatabaseAvailable();
    if (available) {
      res.status(200).json({ status: 'ok' });
      return;
    }
    res.status(503).json({ status: 'unavailable' });
  };
}

export = HealthController;
