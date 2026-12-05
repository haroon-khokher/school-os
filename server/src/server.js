'use strict';

const http = require('http');
const { env } = require('./config/env');
const { connectDb, disconnectDb } = require('./config/db');
const { createApp } = require('./app');
const { initRealtime } = require('./services/realtime');
const { scheduleMonthlyVouchers } = require('./jobs/monthlyVouchers');

async function main() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required (see .env.example)');
  }

  await connectDb(env.MONGODB_URI);
  const app = createApp();
  const server = http.createServer(app);
  initRealtime(server);

  const cronJob = env.ENABLE_CRON === 'true' ? scheduleMonthlyVouchers() : null;

  server.on('error', (err) => {
    if (err.code !== 'EADDRINUSE') {
      console.error('Server failed:', err);
      process.exit(1);
      return;
    }

    const probe = http.get(`http://127.0.0.1:${env.PORT}/api/health`, (response) => {
      let body = '';
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', async () => {
        if (response.statusCode === 200 && body.includes('"status":"ok"')) {
          console.log(`SchoolOS API is already running on http://localhost:${env.PORT}`);
          await disconnectDb();
          process.exit(0);
          return;
        }
        console.error(`Port ${env.PORT} is occupied by another process. Stop it or set PORT to a different value.`);
        await disconnectDb();
        process.exit(1);
      });
    });

    probe.setTimeout(3000, () => {
      probe.destroy();
      console.error(`Port ${env.PORT} is occupied and the existing service did not respond to the health check.`);
      process.exit(1);
    });
    probe.on('error', async () => {
      console.error(`Port ${env.PORT} is occupied by another process. Stop it or set PORT to a different value.`);
      await disconnectDb();
      process.exit(1);
    });
  });

  server.listen(env.PORT, () => {
    console.log(`SchoolOS API listening on http://localhost:${env.PORT}`);
  });

  let closing = false;
  const shutdown = async (signal) => {
    if (closing) return;
    closing = true;
    console.log(`\n${signal}: shutting down gracefully...`);
    if (cronJob) cronJob.stop();
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

