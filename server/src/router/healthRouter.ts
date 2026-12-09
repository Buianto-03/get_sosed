import { Router } from 'express';
import healthController = require('../controllers/healthController');

const router = Router();

router.get('/', healthController.getHealth);

export = router;
