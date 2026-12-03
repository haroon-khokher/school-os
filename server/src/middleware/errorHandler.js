'use strict';

const { env } = require('../config/env');

const notFoundHandler = (req, res) => res.status(404).json({ error: { message: 'Route not found', details: null } });

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err?.code === 11000) {
    return res.status(409).json({ error: { message: 'A record with this unique value already exists', details: err.keyValue || null } });
  }
  if (err?.name === 'CastError') {
    return res.status(400).json({ error: { message: `Invalid ${err.path}`, details: null } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { message: 'Request body is not valid JSON', details: null } });
  }

  const status = err.status || 500;
  if (status >= 500 && !env.isTest) console.error(err);
  return res.status(status).json({
    error: { message: status >= 500 ? 'Internal server error' : err.message, details: status >= 500 ? null : err.details || null },
  });
}

module.exports = { errorHandler, notFoundHandler };
