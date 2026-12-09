import dotenv = require('dotenv');
import envConfig = require('./configs/env');
import errorDetails = require('./utils/errorDetails');

dotenv.config();
try {
  envConfig.assertEnv();
} catch (error) {
  console.error(errorDetails(error).message);
  process.exit(1);
}

import app = require('./app');
import db = require('../db/models');
import wsServer = require('./ws/wsServer');
import connection = require('./ws/connection');

const PORT = process.env.PORT || 3000;
// Keep below stop_grace_period (15s) in compose so the forced exit is logged
// before Docker sends SIGKILL.
const SHUTDOWN_TIMEOUT_MS = 8_000;

// `app` is the http.Server created in app.ts.
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

let shuttingDown = false;

const shutdown = (signal: string) => {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`${signal} received, shutting down`);
  const forceExit = setTimeout(() => {
    console.error('Graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  connection.closeAll();
  wsServer.close();
  app.close(async () => {
    try {
      await db.sequelize.close();
      process.exit(0);
    } catch (error) {
      console.error('Cannot close database connection:', error);
      process.exit(1);
    }
  });
  app.closeIdleConnections();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
