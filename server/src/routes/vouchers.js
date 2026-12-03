'use strict';

const express = require('express');
const mongoose = require('mongoose');
const Student = require('../models/Student');
const { validate } = require('../middleware/validate');
const { requireRole } = require('../middleware/authenticate');
const schemas = require('../validation/schemas');
const { allowedStudentIds, assertStudentAccess } = require('../services/scope');
const { generateVouchers } = require('../services/voucherService');
const { listVouchers, getVoucher, allVouchers, listDefaulters } = require('../services/ledger');
const { voucherPdf } = require('../services/pdfService');
const { sendFeeReminders } = require('../services/whatsappService');
const { dueDateFor } = require('../utils/dates');
const { DUE_DAY } = require('../config/school');
const { notFound } = require('../utils/httpError');

const router = express.Router();
const ObjectId = mongoose.Types.ObjectId;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Money screens: teachers have no access; parents and students only reach their own children.
router.use(requireRole('admin', 'parent', 'student'));

router.post('/generate', requireRole('admin'), validate({ body: schemas.generateVouchers }), async (req, res) => {
  const { month, dueDate, classId, lateFeeAmount } = req.valid.body;
  const due = dueDate ? new Date(`${dueDate}T23:59:59.999Z`) : dueDateFor(month, DUE_DAY);
  res.status(201).json(await generateVouchers({ month, dueDate: due, classId, lateFeeAmount }));
});

router.get('/', validate({ query: schemas.listVouchers }), async (req, res) => {
  const { month, status, overdue, classId, studentId, search, ...paging } = req.valid.query;
  const match = {};
  if (month) match.month = month;

  let ids = await allowedStudentIds(req.user);
  if (classId || search || studentId) {
    const filter = {};
    if (classId) filter.classId = classId;
    if (studentId) filter._id = studentId;
    if (search) { const rx = new RegExp(escapeRegex(search), 'i'); filter.$or = [{ name: rx }, { grNumber: rx }]; }
    if (ids) filter._id = { ...(filter._id ? { $eq: filter._id } : {}), $in: ids };
    ids = await Student.find(filter).distinct('_id');
  }
  if (ids) match.studentId = { $in: ids.map((i) => new ObjectId(i)) };

  res.json(await listVouchers({ match, status, overdueOnly: overdue === 'true', page: paging.page, limit: paging.limit }));
});

router.get('/defaulters', requireRole('admin'), validate({ query: schemas.defaulters }), async (req, res) => {
  res.json(await listDefaulters({ page: req.valid.query.page, limit: req.valid.query.limit }));
});

router.post('/defaulters/remind', requireRole('admin'), validate({ body: schemas.reminderBody }), async (req, res) => {
  const ids = req.valid.body.studentIds?.map((i) => new ObjectId(i)) || null;
  res.json(await sendFeeReminders(ids));
});

// The whole school's monthly vouchers as one PDF (one per page).
router.get('/pdf', requireRole('admin'), validate({ query: schemas.vouchersPdf }), async (req, res) => {
  const { month, classId } = req.valid.query;
  const match = { month };
  if (classId) match.studentId = { $in: await Student.find({ classId }).distinct('_id') };
  const vouchers = await allVouchers(match);
  if (!vouchers.length) throw notFound(`No vouchers for ${month}. Generate them first.`);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="vouchers-${month}.pdf"`);
  voucherPdf(vouchers).pipe(res);
});

async function loadScoped(req) {
  const voucher = await getVoucher(req.valid.params.id);
  if (!voucher) throw notFound('Voucher not found');
  await assertStudentAccess(req.user, voucher.studentId._id);
  return voucher;
}

router.get('/:id', validate({ params: schemas.id }), async (req, res) => {
  res.json({ data: await loadScoped(req) });
});

router.get('/:id/pdf', validate({ params: schemas.id }), async (req, res) => {
  const voucher = await loadScoped(req);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${voucher.voucherNo}.pdf"`);
  voucherPdf([voucher]).pipe(res);
});

module.exports = router;
