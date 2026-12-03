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

