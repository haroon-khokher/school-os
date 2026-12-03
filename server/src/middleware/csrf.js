'use strict';

const { env } = require('../config/env');
const { forbidden } = require('../utils/httpError');

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * The login cookie is SameSite=None in production (React on Vercel, API on Render), so state-changing
 * requests must come from an allowed origin. Server-to-server calls (no Origin) are fine in dev and tests.
 */
function csrfGuard(req, res, next) {
  if (!UNSAFE.has(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) {
    if (env.isProduction && req.cookies?.token) throw forbidden('Cross-site request rejected');
    return next();
  }
  const trusted = env.clientOrigins.includes(origin.replace(/\/$/, '')) || (!env.isProduction && LOCAL.test(origin));
  if (!trusted) throw forbidden('Cross-site request rejected');
  return next();
}

module.exports = { csrfGuard };
