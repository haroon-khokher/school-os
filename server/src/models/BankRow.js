'use strict';

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const bankRowSchema = new mongoose.Schema({
  batchId: { type: String, required: true, index: true },
  bankRef: { type: String, required: true, unique: true },
  date: { type: Date },
  amount: { type: Number, required: true },
  narration: { type: String, default: '' },
  voucherNo: { type: String, default: '' },
  voucherId: { type: ObjectId, ref: 'Voucher', default: null },
  paymentId: { type: ObjectId, ref: 'Payment', default: null },
  // matched = payment recorded; unmatched = no voucher number found; review = voucher found but a human must decide
  status: { type: String, enum: ['matched', 'unmatched', 'review'], required: true },
  reason: { type: String, default: '' },
}, { timestamps: true });

bankRowSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.models.BankRow || mongoose.model('BankRow', bankRowSchema);
