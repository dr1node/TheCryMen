require('dotenv').config();

const PgSession = require('connect-pg-simple')(require('express-session'));
const { Pool } = require('pg');
const { createApp } = require('./app');
const { loadConfig } = require('./config');
const { createMfaCrypto } = require('./mfa');
const { UserRepository } = require('./repository');

async function start() {
  const config = loadConfig();
  const pool = new Pool({
    connectionString: config.databaseUrl,
    ssl: config.databaseSsl ? { rejectUnauthorized: true } : false,
    max: 10,
    idleTimeoutMillis: 30000
  });

  try {
    const repository = new UserRepository(pool);
    await repository.migrate();

    const sessionStore = new PgSession({
      pool,
      tableName: 'user_sessions',
      createTableIfMissing: true,
      pruneSessionInterval: 15
    });
    const app = createApp({
      repository,
      sessionStore,
      sessionSecret: config.sessionSecret,
      mfaCrypto: createMfaCrypto(config.mfaEncryptionKey),
      production: config.production
    });
    const server = app.listen(config.port, config.host, () => {
      console.log(`Secure Authentication System listening on ${config.host}:${config.port}`);
    });

    async function shutdown() {
      server.close(async (error) => {
        if (error) {
          console.error(error);
          process.exitCode = 1;
        }
        await pool.end();
      });
    }

    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    await pool.end();
    throw error;
  }
}

start().catch((error) => {
  console.error('Failed to start Secure Authentication System:', error);
  process.exitCode = 1;
});
