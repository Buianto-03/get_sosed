import { Router } from 'express';
import HealthController = require('../controllers/healthController');

interface HealthRouterDeps {
  healthController: HealthController;
}

function createHealthRouter({ healthController }: HealthRouterDeps) {
  const router = Router();

  router.get('/', healthController.getHealth);

  return router;
}

export = createHealthRouter;
