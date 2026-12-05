'use strict';

const { loadEnv } = require('../src/config/env');

describe('production environment configuration', () => {
  test('accepts PUBLIC_SERVER_FILE as the frontend origin', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/schoolos_db',
      JWT_SECRET: 'a-production-secret-that-is-at-least-32-characters',
      PUBLIC_SERVER_FILE: 'https://school-os-ochre.vercel.app/',
      ENABLE_CRON: 'false',
    });
    expect(env.clientOrigins).toEqual(['https://school-os-ochre.vercel.app']);
  });

  test('still accepts the standard CLIENT_ORIGIN setting', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/schoolos_db',
      JWT_SECRET: 'a-production-secret-that-is-at-least-32-characters',
      CLIENT_ORIGIN: 'https://one.example.com, https://two.example.com/',
      ENABLE_CRON: 'false',
    });
    expect(env.clientOrigins).toEqual(['https://one.example.com', 'https://two.example.com']);
  });

  test('detects Render production hosting when NODE_ENV is omitted', () => {
    const env = loadEnv({
      RENDER: 'true',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/schoolos_db',
      JWT_SECRET: 'a-production-secret-that-is-at-least-32-characters',
      PUBLIC_SERVER_FILE: 'https://school-os-ochre.vercel.app',
      ENABLE_CRON: 'false',
    });
    expect(env.isProduction).toBe(true);
  });
});
