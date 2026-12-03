'use strict';

const mongoose = require('mongoose');
const Voucher = require('../models/Voucher');

/**
 * MongoDB version of money.computeLedger. Adds paid / lateFee / payable / remaining / status /
 * isOverdue to each voucher by reading the payments collection. tests/money.test.js proves both
 * versions give identical answers.
 */
function ledgerStages(asOf = new Date()) {
  return [
    { $lookup: { from: 'payments', localField: '_id', foreignField: 'voucherId', as: 'payments', pipeline: [{ $project: { amount: 1, paidAt: 1 } }] } },
    {
      $addFields: {
        base: { $subtract: ['$subtotal', '$discount'] },
        paid: { $sum: '$payments.amount' },
        paidByDue: {
          $sum: {
            $map: {
              input: { $filter: { input: '$payments', as: 'p', cond: { $lte: ['$$p.paidAt', '$dueDate'] } } },
              as: 'p',
              in: '$$p.amount',
            },
          },
        },
      },
    },
    { $addFields: { lateFee: { $cond: [{ $and: [{ $gt: [asOf, '$dueDate'] }, { $lt: ['$paidByDue', '$base'] }] }, '$lateFeeAmount', 0] } } },
    { $addFields: { payable: { $add: ['$base', '$lateFee'] } } },
    { $addFields: { remaining: { $max: [0, { $subtract: ['$payable', '$paid'] }] } } },
    {
      $addFields: {
        status: { $switch: { branches: [{ case: { $eq: ['$remaining', 0] }, then: 'paid' }, { case: { $gt: ['$paid', 0] }, then: 'partial' }], default: 'unpaid' } },
        isOverdue: { $and: [{ $gt: ['$remaining', 0] }, { $gt: [asOf, '$dueDate'] }] },
      },
    },
    { $project: { payments: 0, paidByDue: 0 } },
  ];
}

const STUDENT_POPULATE = {
  path: 'studentId',
  select: 'grNumber name fatherName guardianName guardianPhone classId sectionId',
  populate: [{ path: 'classId', select: 'name' }, { path: 'sectionId', select: 'name' }],
};

const pageOf = (page, limit) => {
  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(100, Math.max(1, Number(limit) || 25));
  return { page: p, limit: l, skip: (p - 1) * l };
};

const paginationOf = ({ page, limit }, total) => ({ page, limit, total, pages: Math.ceil(total / limit) });

/** Paginated vouchers with derived ledger fields. `match` is a plain MongoDB filter on vouchers. */
async function listVouchers({ match = {}, status, overdueOnly = false, page, limit, sort = { month: -1, voucherNo: 1 }, asOf = new Date() }) {
  const pg = pageOf(page, limit);
  const after = [];
  if (status) after.push({ $match: { status } });
  if (overdueOnly) after.push({ $match: { isOverdue: true } });

  const [result] = await Voucher.aggregate([
    { $match: match },
    ...ledgerStages(asOf),
    ...after,
    { $facet: { data: [{ $sort: sort }, { $skip: pg.skip }, { $limit: pg.limit }], total: [{ $count: 'n' }] } },
  ]);
  const data = await Voucher.populate(result.data, STUDENT_POPULATE);
  return { data, pagination: paginationOf(pg, result.total[0]?.n || 0) };
}

/** One voucher with its derived ledger, or null. */
async function getVoucher(id, asOf = new Date()) {
  const [voucher] = await Voucher.aggregate([{ $match: { _id: new mongoose.Types.ObjectId(id) } }, ...ledgerStages(asOf)]);
  if (!voucher) return null;
  const [populated] = await Voucher.populate([voucher], STUDENT_POPULATE);
  return populated;
}

/** Every voucher in `match` with derived ledger, unpaginated (PDF batches, exports). */
async function allVouchers(match, asOf = new Date()) {
  const vouchers = await Voucher.aggregate([{ $match: match }, ...ledgerStages(asOf), { $sort: { voucherNo: 1 } }]);
  return Voucher.populate(vouchers, STUDENT_POPULATE);
}

/** Live defaulters: one row per student with money overdue, largest balance first. */
async function listDefaulters({ studentIds = null, page, limit, asOf = new Date() }) {
  const pg = pageOf(page, limit);
  const match = { dueDate: { $lt: asOf } };
  if (studentIds) match.studentId = { $in: studentIds };

  const [result] = await Voucher.aggregate([
    { $match: match },
    ...ledgerStages(asOf),
    { $match: { remaining: { $gt: 0 } } },
    {
      $group: {
        _id: '$studentId',
        outstanding: { $sum: '$remaining' },
        overdueVouchers: { $sum: 1 },
        oldestDueDate: { $min: '$dueDate' },
        vouchers: { $push: { _id: '$_id', voucherNo: '$voucherNo', month: '$month', remaining: '$remaining', status: '$status' } },
      },
    },
    { $facet: { data: [{ $sort: { outstanding: -1, _id: 1 } }, { $skip: pg.skip }, { $limit: pg.limit }], total: [{ $count: 'n' }], totals: [{ $group: { _id: null, outstanding: { $sum: '$outstanding' } } }] } },
  ]);

  const rows = result.data.map(({ _id, ...rest }) => ({ studentId: _id, ...rest }));
  const students = await mongoose.model('Student').find({ _id: { $in: rows.map((r) => r.studentId) } })
    .select('grNumber name guardianName guardianPhone classId sectionId')
    .populate('classId', 'name').populate('sectionId', 'name').lean();
  const byId = new Map(students.map((s) => [String(s._id), s]));
  const data = rows.map((r) => ({ ...r, student: byId.get(String(r.studentId)) || null }));

  return {
    data,
    totalOutstanding: result.totals[0]?.outstanding || 0,
    pagination: paginationOf(pg, result.total[0]?.n || 0),
  };
}

module.exports = { ledgerStages, listVouchers, getVoucher, allVouchers, listDefaulters, pageOf, paginationOf };
