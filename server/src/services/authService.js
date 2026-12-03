'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { env } = require('../config/env');
const { unauthorized, HttpError } = require('../utils/httpError');

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const BAD_LOGIN = 'Incorrect login details';

const hashPassword = (plain) => bcrypt.hash(plain, 10);

/** Accepts email, username, phone (03xx or +923xx) or GR number in one box. */
function identifierQuery(identifier) {
  const id = identifier.trim();
  const compact = id.replace(/[\s-]/g, '');
  const conditions = [{ email: id.toLowerCase() }, { username: id.toLowerCase() }, { grNumber: id.toUpperCase() }, { phone: id }];
  if (/^(\+92|92|0)?3\d{9}$/.test(compact)) conditions.push({ phone: `+92${compact.replace(/^(\+92|92|0)/, '')}` });
  return { $or: conditions };
}

const publicUser = (u) => ({
  id: String(u._id), name: u.fullName, role: u.role, email: u.email, username: u.username,
  studentId: u.studentId ? String(u.studentId) : null, studentIds: (u.studentIds || []).map(String), mustChangePassword: u.mustChangePassword,
});

async function login(identifier, password) {
  const user = await User.findOne(identifierQuery(identifier)).select('+passwordHash');
  if (!user) throw unauthorized(BAD_LOGIN);
  if (user.lockUntil && user.lockUntil > new Date()) throw new HttpError(423, 'Too many wrong attempts. Try again in a few minutes.');

  if (!(await bcrypt.compare(password, user.passwordHash))) {
    user.failedAttempts += 1;
    if (user.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      user.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
      user.failedAttempts = 0;
    }
    await user.save();
    throw unauthorized(BAD_LOGIN);
  }
  if (!user.active) throw new HttpError(403, 'This account has been disabled');

  user.failedAttempts = 0;
  user.lockUntil = null;
  user.lastLoginAt = new Date();
  await user.save();
  return { token: jwt.sign({ sub: String(user._id), role: user.role }, env.JWT_SECRET, { expiresIn: '8h' }), user: publicUser(user) };
}

async function changePassword(userId, currentPassword, newPassword) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) throw unauthorized('Current password is incorrect');
  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  await user.save();
}

module.exports = { login, changePassword, hashPassword, publicUser };
