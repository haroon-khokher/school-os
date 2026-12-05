'use strict';

require('dotenv').config({ quiet: true });
const { z } = require('zod');

const DEV_JWT_SECRET = 'development-only-secret-change-before-deploying';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1).optional(),
  JWT_SECRET: z.string().optional(),
  CLIENT_ORIGIN: z.string().optional(),
  PUBLIC_SERVER_FILE: z.string().optional(),
  ENABLE_CRON: z.enum(['true', 'false']).default('true'),
  SEED_STUDENTS: z.coerce.number().int().min(600).max(1000).default(800),
  ADMIN_PASSWORD: z.string().min(8).default('Admin@123'),
  WHATSAPP_ENABLED: z.enum(['true', 'false']).default('false'),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
});

function loadEnv(source = process.env) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${problems}`);
  }
  const env = parsed.data;
  if ((env.NODE_ENV === 'production' || source.RENDER === 'true') && (!env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
    throw new Error('JWT_SECRET must be set to at least 32 random characters in production');
  }
  if ((env.NODE_ENV === 'production' || source.RENDER === 'true') && !env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required in production');
  }
  const isProduction = env.NODE_ENV === 'production' || source.RENDER === 'true';
  const configuredOrigin = env.PUBLIC_SERVER_FILE || env.CLIENT_ORIGIN;
  const originSource = configuredOrigin || (isProduction ? '' : 'http://localhost:5173');
  const clientOrigins = originSource.split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean);
  if (isProduction && clientOrigins.length === 0) {
    throw new Error('PUBLIC_SERVER_FILE or CLIENT_ORIGIN is required in production');
  }
  return {
    ...env,
    JWT_SECRET: env.JWT_SECRET || DEV_JWT_SECRET,
    isProduction,
    isTest: env.NODE_ENV === 'test',
    clientOrigins,
  };
}

module.exports = { loadEnv, env: loadEnv() };
