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

// Imported after assertEnv: db/models reads the environment on import.
import createContainer = require('./container');

const config = envConfig.loadConfig();
const { server, wsServer, chatConnections, sequelize } =
  createContainer(config);

// Keep below stop_grace_period (15s) in compose so the forced exit is logged
// before Docker sends SIGKILL.
const SHUTDOWN_TIMEOUT_MS = 8_000;

// `server` is the http.Server created by createApp in app.ts.
server.listen(config.port, () => {
  console.log(`Server is running on port ${config.port}`);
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

  chatConnections.closeAll();
  wsServer.close();
  server.close(async () => {
    try {
      await sequelize.close();
      process.exit(0);
    } catch (error) {
      console.error('Cannot close database connection:', error);
      process.exit(1);
    }
  });
  server.closeIdleConnections();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
