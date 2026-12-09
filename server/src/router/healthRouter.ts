import { Router } from 'express';
import db = require('../../db/models');
import HealthService = require('../service/healthService');
import HealthController = require('../controllers/healthController');

const healthController = new HealthController(new HealthService(db.sequelize));

const router = Router();

router.get('/', healthController.getHealth);

export = router;
