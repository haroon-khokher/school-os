'use strict';

const express = require('express');
const Message = require('../models/Message');
const { requireRole } = require('../middleware/authenticate');
const { pageOf, paginationOf } = require('../services/ledger');

const router = express.Router();
router.use(requireRole('admin'));

router.get('/', async (req, res) => {
  const pg = pageOf(req.query.page, req.query.limit);
  const [data, total] = await Promise.all([
    Message.find().populate('studentId', 'name grNumber').sort({ createdAt: -1 }).skip(pg.skip).limit(pg.limit).lean(),
    Message.countDocuments(),
  ]);
  res.json({ data, pagination: paginationOf(pg, total) });
});

module.exports = router;
