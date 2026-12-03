'use strict';

const express = require('express');
const User = require('../models/User');
const Student = require('../models/Student');
const { validate } = require('../middleware/validate');
const { requireRole } = require('../middleware/authenticate');
const schemas = require('../validation/schemas');
const { hashPassword } = require('../services/authService');
const { pageOf, paginationOf } = require('../services/ledger');
const { badRequest, notFound, conflict } = require('../utils/httpError');

const router = express.Router();
router.use(requireRole('admin'));

/** Parent accounts get the named children plus their siblings; a student account gets exactly one child. */
async function resolveChildren(role, grNumbers = []) {
  if (role === 'teacher' || role === 'admin') return [];
  if (!grNumbers.length) throw badRequest(`A ${role} account needs at least one GR number`);
  const students = await Student.find({ grNumber: { $in: grNumbers.map((g) => g.toUpperCase()) } }).select('grNumber siblingGroupId').lean();
  const missing = grNumbers.filter((g) => !students.some((s) => s.grNumber === g.toUpperCase()));
  if (missing.length) throw badRequest(`Unknown GR number: ${missing.join(', ')}`);
  if (role === 'student') {
    if (students.length !== 1) throw badRequest('A student account links to exactly one GR number');
    return students;
  }
  const groups = students.map((s) => s.siblingGroupId).filter(Boolean);
  const siblings = groups.length ? await Student.find({ siblingGroupId: { $in: groups } }).select('_id').lean() : [];
  return [...new Map([...students, ...siblings].map((s) => [String(s._id), s])).values()];
}

router.post('/', validate({ body: schemas.createUser }), async (req, res) => {
  const { password, grNumbers, ...data } = req.valid.body;
  const children = await resolveChildren(data.role, grNumbers);
  const fields = { ...data, passwordHash: await hashPassword(password), mustChangePassword: true };
  if (data.role === 'parent') fields.studentIds = children.map((s) => s._id);
  if (data.role === 'student') { fields.studentId = children[0]._id; fields.grNumber = children[0].grNumber; }
  const user = await User.create(fields).catch((err) => {
    if (err.code === 11000) throw conflict('Another account already uses that username, email, phone or GR number');
    throw err;
  });
  res.status(201).json({ data: { id: user._id, fullName: user.fullName, role: user.role, studentIds: user.studentIds } });
});

router.get('/', validate({ query: schemas.listUsers }), async (req, res) => {
  const { role, search, ...paging } = req.valid.query;
  const pg = pageOf(paging.page, paging.limit);
  const filter = {};
  if (role) filter.role = role;
  if (search) filter.fullName = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const [data, total] = await Promise.all([
    User.find(filter).select('fullName role username email phone grNumber active lastLoginAt studentIds').sort({ role: 1, fullName: 1 }).skip(pg.skip).limit(pg.limit).lean(),
    User.countDocuments(filter),
  ]);
  res.json({ data, pagination: paginationOf(pg, total) });
});

router.post('/:id/reset-password', validate({ params: schemas.id, body: schemas.resetPassword }), async (req, res) => {
  const user = await User.findByIdAndUpdate(req.valid.params.id, { passwordHash: await hashPassword(req.valid.body.newPassword), mustChangePassword: true, failedAttempts: 0, lockUntil: null });
  if (!user) throw notFound('User not found');
  res.json({ message: 'Password reset. The user must change it at next login.' });
});

router.patch('/:id/active', validate({ params: schemas.id, body: schemas.setActive }), async (req, res) => {
  if (String(req.user.id) === req.valid.params.id) throw badRequest('You cannot disable your own account');
  const user = await User.findByIdAndUpdate(req.valid.params.id, { active: req.valid.body.active }, { returnDocument: 'after' });
  if (!user) throw notFound('User not found');
  res.json({ data: { id: user._id, active: user.active } });
});

module.exports = router;
