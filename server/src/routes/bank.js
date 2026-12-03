'use strict';

const express = require('express');
const multer = require('multer');
const BankRow = require('../models/BankRow');
const { validate } = require('../middleware/validate');
const { requireRole } = require('../middleware/authenticate');
const schemas = require('../validation/schemas');
const { reconcileStatement, matchManually } = require('../services/reconciliationService');
const { pageOf, paginationOf } = require('../services/ledger');
const { badRequest } = require('../utils/httpError');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
router.use(requireRole('admin'));

router.post('/upload', upload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('Choose the bank statement CSV');
  res.json(await reconcileStatement(req.file, req.user.id));
});

router.get('/rows', validate({ query: schemas.bankRows }), async (req, res) => {
  const { status, ...paging } = req.valid.query;
  const pg = pageOf(paging.page, paging.limit);
  const filter = status ? { status } : {};
  const [data, total, counts] = await Promise.all([
    BankRow.find(filter).sort({ createdAt: -1, _id: -1 }).skip(pg.skip).limit(pg.limit).lean(),
    BankRow.countDocuments(filter),
    BankRow.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  res.json({ data, pagination: paginationOf(pg, total), counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) });
});

router.patch('/rows/:id/match', validate({ params: schemas.id, body: schemas.bankMatch }), async (req, res) => {
  res.json({ data: await matchManually(req.valid.params.id, req.valid.body.voucherNo, req.user.id) });
});

module.exports = router;
