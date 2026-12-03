'use strict';

const Student = require('../models/Student');
const FeeHead = require('../models/FeeHead');
const Discount = require('../models/Discount');
const Voucher = require('../models/Voucher');
const { calculateDiscount, voucherNumber } = require('./money');
const { SIBLING_DISCOUNT_PERCENT, TUITION_HEAD, LATE_FEE_AMOUNT } = require('../config/school');
const { broadcast } = require('./realtime');

/** Every active student except the first (lowest GR number) of each family counts as a sibling. */
async function siblingIds() {
  const members = await Student.find({ status: 'active', siblingGroupId: { $ne: null } })
    .select('grNumber siblingGroupId').sort({ grNumber: 1 }).lean();
  const seen = new Set();
  const siblings = new Set();
  for (const m of members) {
    if (seen.has(m.siblingGroupId)) siblings.add(String(m._id));
    else seen.add(m.siblingGroupId);
  }
  return siblings;
}

function buildVoucherDoc({ student, month, dueDate, lateFeeAmount, heads, isSibling, scholarships }) {
  const items = heads
    .filter((h) => !h.classId || String(h.classId) === String(student.classId))
    .map((h) => ({ name: h.name, amount: h.amount }));
  if (!items.length) return null;

  const { subtotal, discount, breakdown } = calculateDiscount({
    items, tuitionHead: TUITION_HEAD, isSibling, siblingPercent: SIBLING_DISCOUNT_PERCENT, scholarships,
  });
  return {
    voucherNo: voucherNumber(month, student.grNumber),
    studentId: student._id,
    month,
    dueDate,
    items,
    subtotal,
    discount,
    discountBreakdown: breakdown,
    lateFeeAmount,
    ledgerVersion: 0,
  };
}

/**
 * Generate one voucher per active student for `month`. Safe to run twice: each student+month is an
 * upsert with $setOnInsert, backed by the unique (studentId, month) index, so nobody is billed twice.
 */
async function generateVouchers({ month, dueDate, classId = null, lateFeeAmount = LATE_FEE_AMOUNT }) {
  const filter = { status: 'active' };
  if (classId) filter.classId = classId;

  const [students, heads, siblings] = await Promise.all([
    Student.find(filter).select('grNumber classId').sort({ grNumber: 1 }).lean(),
    FeeHead.find({ active: true }).lean(),
    siblingIds(),
  ]);
  const scholarships = await Discount.find({
    studentId: { $in: students.map((s) => s._id) },
    validFrom: { $lte: month },
    $or: [{ validTo: null }, { validTo: { $gte: month } }],
  }).lean();
  const byStudent = new Map();
  scholarships.forEach((d) => byStudent.set(String(d.studentId), [...(byStudent.get(String(d.studentId)) || []), d]));

  const docs = [];
  let withoutFeeStructure = 0;
  for (const student of students) {
    const doc = buildVoucherDoc({
      student, month, dueDate, lateFeeAmount, heads,
      isSibling: siblings.has(String(student._id)),
      scholarships: byStudent.get(String(student._id)) || [],
    });
    if (doc) docs.push(doc); else withoutFeeStructure += 1;
  }

  let created = 0;
  if (docs.length) {
    const ops = docs.map((doc) => ({
      updateOne: { filter: { studentId: doc.studentId, month: doc.month }, update: { $setOnInsert: doc }, upsert: true },
    }));
    try {
      created = (await Voucher.bulkWrite(ops, { ordered: false })).upsertedCount;
    } catch (err) {
      // A parallel run won the race for some rows; the unique index kept them single.
      if (err.code !== 11000 && !err.result) throw err;
      created = err.result?.upsertedCount ?? 0;
    }
  }

  broadcast('ledger:changed');
  return { month, created, alreadyIssued: docs.length - created, withoutFeeStructure };
}

module.exports = { generateVouchers, buildVoucherDoc };
