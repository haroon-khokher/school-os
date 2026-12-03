'use strict';

const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const User = require('../models/User');
const { unauthorized, forbidden } = require('../utils/httpError');

/** Reads the httpOnly JWT cookie (or Bearer header), then loads the live user so deactivation applies at once. */
async function authenticate(req, res, next) {
  const token = req.cookies?.token || req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) throw unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET);
  } catch {
    throw unauthorized('Session expired. Please log in again.');
  }

  const user = await User.findById(payload.sub).lean();
  if (!user || !user.active) throw unauthorized('Account not found or disabled');

  req.user = {
    id: user._id,
    role: user.role,
    fullName: user.fullName,
    studentIds: user.studentIds || [],
    studentId: user.studentId || null,
    mustChangePassword: user.mustChangePassword,
  };
  next();
}

/** Server-side role check. Hiding a button in React is not security. */
const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw forbidden('Your role cannot perform this action');
  next();
};

module.exports = { authenticate, requireRole };
