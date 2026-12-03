'use strict';

const express = require('express');
const FeeHead = require('../models/FeeHead');
const Discount = require('../models/Discount');
const { validate } = require('../middleware/validate');
const { requireRole } = require('../middleware/authenticate');
const schemas = require('../validation/schemas');
const { notFound } = require('../utils/httpError');

const router = express.Router();
router.use(requireRole('admin'));

router.get('/fee-heads', async (req, res) => {
  res.json({ data: await FeeHead.find().populate('classId', 'name').sort({ name: 1 }).lean() });
});
router.post('/fee-heads', validate({ body: schemas.feeHead }), async (req, res) => {
  res.status(201).json({ data: await FeeHead.create({ ...req.valid.body, classId: req.valid.body.classId || null }) });
});
router.put('/fee-heads/:id', validate({ params: schemas.id, body: schemas.feeHead }), async (req, res) => {
  const head = await FeeHead.findByIdAndUpdate(req.valid.params.id, { ...req.valid.body, classId: req.valid.body.classId || null }, { returnDocument: 'after', runValidators: true });
  if (!head) throw notFound('Fee head not found');
  res.json({ data: head });
});

router.get('/scholarships', async (req, res) => {
  res.json({ data: await Discount.find().populate('studentId', 'name grNumber').sort({ createdAt: -1 }).limit(200).lean() });
});
router.post('/scholarships', validate({ body: schemas.scholarship }), async (req, res) => {
  res.status(201).json({ data: await Discount.create({ ...req.valid.body, validTo: req.valid.body.validTo || null }) });
});
router.delete('/scholarships/:id', validate({ params: schemas.id }), async (req, res) => {
  if (!(await Discount.findByIdAndDelete(req.valid.params.id))) throw notFound('Scholarship not found');
  res.json({ message: 'Scholarship removed. It no longer applies to future vouchers.' });
});

module.exports = router;
