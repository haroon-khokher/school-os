'use strict';

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;
const whole = { validator: Number.isInteger, message: '{PATH} must be whole rupees' };

/**
 * A voucher stores what was billed, never what is owed. Paid / remaining / late fee / status are
 * always derived from the payments collection (see services/money.js and services/ledger.js).
 */
const voucherSchema = new mongoose.Schema({
  voucherNo: { type: String, required: true, unique: true },
  studentId: { type: ObjectId, ref: 'Student', required: true },
  month: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
  dueDate: { type: Date, required: true },
  items: [{ _id: false, name: String, amount: { type: Number, validate: whole } }],
  subtotal: { type: Number, required: true, min: 0, validate: whole },
  discount: { type: Number, default: 0, min: 0, validate: whole },
  discountBreakdown: [{ _id: false, label: String, amount: { type: Number, validate: whole } }],
  lateFeeAmount: { type: Number, default: 0, min: 0, validate: whole }, // charged only if the base fee is unpaid after dueDate
  // Touched inside every payment transaction so two simultaneous payments on one voucher cannot both succeed.
  ledgerVersion: { type: Number, default: 0 },
}, { timestamps: true });

// The guard against double billing: one voucher per student per month, enforced by MongoDB itself.
voucherSchema.index({ studentId: 1, month: 1 }, { unique: true });
voucherSchema.index({ month: 1, dueDate: 1 });

module.exports = mongoose.models.Voucher || mongoose.model('Voucher', voucherSchema);
