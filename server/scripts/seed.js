'use strict';

const { env } = require('../src/config/env');
const { connectDb, disconnectDb } = require('../src/config/db');
const { seedSchool } = require('../src/seed/seedSchool');
const Student = require('../src/models/Student');

async function main() {
  if (!env.MONGODB_URI) throw new Error('MONGODB_URI is required (see .env.example)');
  await connectDb(env.MONGODB_URI);

  // The seed REPLACES everything. Refuse to run on a database that already has students unless told to.
  const existing = await Student.estimatedDocumentCount();
  if (existing > 0 && !process.argv.includes('--force')) {
    console.log(`This database already has ${existing} students. Seeding would DELETE all existing data.`);
    console.log('To wipe it and load fresh demo data, run:  npm run seed -- --force');
    return;
  }

  console.log('Seeding demo school...');
  const summary = await seedSchool({ students: env.SEED_STUDENTS, adminPassword: env.ADMIN_PASSWORD, log: (m) => console.log(`  ${m}`) });
  console.log('Done:', summary);
  console.log('\nLogins (identifier / password):\n  admin / <ADMIN_PASSWORD, default Admin@123>\n  teacher / Teacher@123\n  parent / Parent@123\n  student / Student@123');
}

main().catch((err) => { console.error(err); process.exitCode = 1; }).finally(disconnectDb);
