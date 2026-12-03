'use strict';

const express = require('express');
const Payment = require('../models/Payment');
const { validate } = require('../middleware/validate');
const { requireRole } = require('../middleware/authenticate');
const schemas = require('../validation/schemas');
const { allowedStudentIds, assertStudentAccess } = require('../services/scope');
const { takePayment } = require('../services/paymentService');
const { getVoucher, pageOf, paginationOf } = require('../services/ledger');
const { receiptPdf } = require('../services/pdfService');
const { notFound } = require('../utils/httpError');

const router = express.Router();
router.use(requireRole('admin', 'parent', 'student'));

// Admin records any method; a parent can pay their own child's voucher through the wallet sandbox. Students cannot pay.
router.post('/', requireRole('admin', 'parent'), validate({ body: schemas.payment }), async (req, res) => {
  const { payment, ledger, replayed } = await takePayment(req.valid.body, req.user);
  res.status(replayed ? 200 : 201).json({ payment, ledger, replayed });
});

router.get('/', validate({ query: schemas.listPayments }), async (req, res) => {
  const { studentId, method, ...paging } = req.valid.query;
  const pg = pageOf(paging.page, paging.limit);
  const filter = {};
  if (method) filter.method = method;
  const ids = await allowedStudentIds(req.user);
  if (ids) filter.studentId = { $in: ids };
  if (studentId) {
    await assertStudentAccess(req.user, studentId);
    filter.studentId = studentId;
  }
  const [data, total] = await Promise.all([
    Payment.find(filter).populate('studentId', 'name grNumber').populate('voucherId', 'voucherNo month').sort({ paidAt: -1 }).skip(pg.skip).limit(pg.limit).lean(),
    Payment.countDocuments(filter),
  ]);
  res.json({ data, pagination: paginationOf(pg, total) });
});

router.get('/:id/receipt', validate({ params: schemas.id }), async (req, res) => {
  const payment = await Payment.findById(req.valid.params.id).lean();
  if (!payment) throw notFound('Payment not found');
  await assertStudentAccess(req.user, payment.studentId);
  const voucher = await getVoucher(payment.voucherId);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${payment.receiptNo}.pdf"`);
  receiptPdf({ payment, voucher, ledger: voucher }).pipe(res);
});

module.exports = router;
