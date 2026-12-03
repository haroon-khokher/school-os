'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const { env } = require('../config/env');
const { validate } = require('../middleware/validate');
const { authenticate } = require('../middleware/authenticate');
const schemas = require('../validation/schemas');
const authService = require('../services/authService');
const User = require('../models/User');

const router = express.Router();

const cookieOptions = (remember) => ({
  httpOnly: true,
  secure: env.isProduction,
  sameSite: env.isProduction ? 'none' : 'lax', // React (Vercel) and the API (Render) are on different sites in production
  maxAge: remember ? 30 * 24 * 3600 * 1000 : 8 * 3600 * 1000,
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 20, skip: () => env.isTest,
  message: { error: { message: 'Too many login attempts. Try again later.', details: null } },
});

router.post('/login', loginLimiter, validate({ body: schemas.login }), async (req, res) => {
  const { identifier, password, rememberMe } = req.valid.body;
  const { token, user } = await authService.login(identifier, password);
  res.cookie('token', token, cookieOptions(rememberMe));
  res.json({ user });
});

router.post('/logout', (req, res) => {
  res.clearCookie('token', { httpOnly: true, secure: env.isProduction, sameSite: env.isProduction ? 'none' : 'lax' });
  res.json({ message: 'Logged out' });
});

router.get('/me', authenticate, async (req, res) => {
  const user = await User.findById(req.user.id).lean();
  res.json({ user: authService.publicUser(user) });
});

router.post('/change-password', authenticate, validate({ body: schemas.changePassword }), async (req, res) => {
  await authService.changePassword(req.user.id, req.valid.body.currentPassword, req.valid.body.newPassword);
  res.json({ message: 'Password changed' });
});

module.exports = router;
