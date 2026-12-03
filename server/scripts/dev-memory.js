'use strict';

const { spawn } = require('child_process');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { connectDb, disconnectDb } = require('../src/config/db');
const { seedSchool } = require('../src/seed/seedSchool');
const fs = require('fs');
const path = require('path');

async function main() {
  const dbPath = path.join(process.cwd(), '.mongodb-memory');
  fs.rmSync(dbPath, { recursive: true, force: true });
  fs.mkdirSync(dbPath, { recursive: true });
  const mongo = await MongoMemoryServer.create({
    instance: { dbName: 'schoolos', dbPath },
  });
  const uri = mongo.getUri();

  process.env.MONGODB_URI = uri;
  process.env.NODE_ENV = 'development';
  process.env.PORT = process.env.PORT || '5000';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'development-only-secret-change-before-deploying';
  process.env.CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
  process.env.ENABLE_CRON = 'false';

  await connectDb(uri);
  await seedSchool({ students: 800, adminPassword: 'Admin@123', log: (message) => console.log(`  ${message}`) });
  await disconnectDb();

  console.log('\nStarting local API with demo data...');
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: process.cwd(),
    env: process.env,
    stdio: 'inherit',
  });

  let stopping = false;
  const stop = async (signal) => {
    if (stopping) return;
    stopping = true;
    child.kill(signal);
    await mongo.stop();
  };

  process.once('SIGINT', () => stop('SIGINT'));
  process.once('SIGTERM', () => stop('SIGTERM'));
  child.on('exit', async (code) => {
    await mongo.stop();
    process.exit(code || 0);
  });
}

main().catch((error) => {
  console.error('Failed to start local demo environment:', error);
  process.exit(1);
});
