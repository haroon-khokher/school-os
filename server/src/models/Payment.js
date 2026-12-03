'use strict';

const mongoose = require('mongoose');
const { PAYMENT_METHODS } = require('../config/school');

const { ObjectId } = mongoose.Schema.Types;

const paymentSchema = new mongoose.Schema({
  receiptNo: { type: String, required: true, unique: true },
  voucherId: { type: ObjectId, ref: 'Voucher', required: true },
  studentId: { type: ObjectId, ref: 'Student', required: true },
  amount: { type: Number, required: true, min: 1, validate: { validator: Number.isInteger, message: 'amount must be whole rupees' } },
  method: { type: String, enum: PAYMENT_METHODS, required: true },
  source: { type: String, enum: ['counter', 'online', 'bank-reconciliation', 'seed'], default: 'counter' },
  reference: { type: String, trim: true, default: '' },
  providerRef: { type: String, default: '' },
  idempotencyKey: { type: String, unique: true, sparse: true },
  recordedBy: { type: ObjectId, ref: 'User' },
  paidAt: { type: Date, default: Date.now },
}, { timestamps: true });

paymentSchema.index({ voucherId: 1, paidAt: 1 });
paymentSchema.index({ studentId: 1, paidAt: -1 });
paymentSchema.index({ paidAt: -1 });

module.exports = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
