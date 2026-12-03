'use strict';

const crypto = require('crypto');
const Voucher = require('../models/Voucher');
const Payment = require('../models/Payment');
const { computeLedger } = require('./money');
const { runInTransaction } = require('../config/db');
const { badRequest, notFound, forbidden } = require('../utils/httpError');
const { WALLET_METHODS } = require('../config/school');
const gateway = require('./gateway');
const { getVoucher } = require('./ledger');
const { broadcast } = require('./realtime');

const receiptNumber = () => `RCP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

/**
 * Record a payment against a voucher inside one MongoDB transaction.
 *
 * The voucher document is touched first (ledgerVersion bump) so two simultaneous payments for the same
 * voucher conflict and one is retried; the second then sees the first payment and cannot overpay.
 * Nothing is ever edited by hand: paid / remaining are derived from the payment records.
 */
async function recordPayment({ voucherId, amount, method, reference = '', providerRef = '', source = 'counter', idempotencyKey, recordedBy, paidAt = new Date() }) {
  const result = await runInTransaction(async (session) => {
    const voucher = await Voucher.findOneAndUpdate({ _id: voucherId }, { $inc: { ledgerVersion: 1 } }, { returnDocument: 'after', session }).lean();
    if (!voucher) throw notFound('Voucher not found');

    if (idempotencyKey) {
      const existing = await Payment.findOne({ idempotencyKey }).session(session).lean();
      if (existing) return { payment: existing, replayed: true, voucher, payments: null };
    }

    const payments = await Payment.find({ voucherId: voucher._id }).session(session).select('amount paidAt').lean();
    const before = computeLedger(voucher, payments, paidAt);
    if (before.remaining === 0) throw badRequest('This voucher is already fully paid');
    if (amount > before.remaining) throw badRequest(`Amount exceeds the remaining balance of Rs ${before.remaining}`, { remaining: before.remaining });

    const [created] = await Payment.create([{
      receiptNo: receiptNumber(), voucherId: voucher._id, studentId: voucher.studentId, amount, method,
      source, reference, providerRef, idempotencyKey, recordedBy, paidAt,
    }], { session });
    return { payment: created.toObject(), replayed: false, voucher, payments: [...payments, created] };
  }, `voucher:${voucherId}`);

  const allPayments = result.payments || await Payment.find({ voucherId }).select('amount paidAt').lean();
  const ledger = computeLedger(result.voucher, allPayments);
  if (!result.replayed) broadcast('ledger:changed', { studentIds: [result.voucher.studentId] });
  return { payment: result.payment, ledger, replayed: result.replayed };
}

/**
 * Entry point for POST /payments. Admin staff record cash, bank and wallet payments; a parent may pay
 * only their own child's voucher, and only through the wallet sandbox.
 */
async function takePayment(input, actor) {
  const voucher = await Voucher.findById(input.voucherId).select('studentId').lean();
  if (!voucher) throw notFound('Voucher not found');

  const isWallet = WALLET_METHODS.includes(input.method);
  if (actor.role === 'parent') {
    if (!actor.studentIds.some((id) => String(id) === String(voucher.studentId))) throw forbidden('This voucher belongs to another family');
    if (!isWallet) throw forbidden('Parents can pay online with JazzCash or Easypaisa only');
  }
  if (isWallet && !input.payerMobile) throw badRequest('Wallet payments need the payer mobile number');

  const base = { voucherId: input.voucherId, amount: input.amount, method: input.method, idempotencyKey: input.idempotencyKey, recordedBy: actor.id };
  if (!isWallet) return recordPayment({ ...base, reference: input.reference || '', source: 'counter' });

  // Validate before charging the wallet so a declined or oversized payment never moves money.
  if (input.idempotencyKey && await Payment.exists({ idempotencyKey: input.idempotencyKey })) {
    return recordPayment({ ...base, reference: input.payerMobile });
  }
  const current = await getVoucher(input.voucherId);
  if (current.remaining === 0) throw badRequest('This voucher is already fully paid');
  if (input.amount > current.remaining) throw badRequest(`Amount exceeds the remaining balance of Rs ${current.remaining}`, { remaining: current.remaining });

  const charge = await gateway.charge({ method: input.method, amount: input.amount, payerMobile: input.payerMobile, voucherNo: input.voucherId });
  try {
    return await recordPayment({ ...base, reference: input.reference || input.payerMobile, providerRef: charge.providerRef, source: 'online' });
  } catch (err) {
    await gateway.refund({ providerRef: charge.providerRef });
    throw err;
  }
}

module.exports = { recordPayment, takePayment };
