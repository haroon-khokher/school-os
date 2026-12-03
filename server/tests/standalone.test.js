'use strict';

/**
 * A plain local mongod (no replica set) cannot run transactions. The server must still be safe there:
 * payments fall back to an in-process lock, so two simultaneous payments still cannot overpay.
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

const { MongoMemoryServer } = require('mongodb-memory-server');

let mongod;
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  const { connectDb, supportsTransactions } = require('../src/config/db');
  await connectDb(mongod.getUri());
  expect(supportsTransactions()).toBe(false);
});
afterAll(async () => {
  await require('../src/config/db').disconnectDb();
  await mongod.stop();
});

test('concurrent payments on a standalone database still cannot overpay', async () => {
  const Voucher = require('../src/models/Voucher');
  const Payment = require('../src/models/Payment');
  const mongoose = require('mongoose');
  const { recordPayment } = require('../src/services/paymentService');

  const voucher = await Voucher.create({
    voucherNo: 'VCH-209901-GR1', studentId: new mongoose.Types.ObjectId(), month: '2099-01', dueDate: new Date('2099-01-10T23:59:59.999Z'),
    items: [{ name: 'Tuition Fee', amount: 5000 }], subtotal: 5000, discount: 0, lateFeeAmount: 500,
  });

  const attempts = await Promise.allSettled([1, 2, 3].map(() => recordPayment({ voucherId: voucher._id, amount: 3000, method: 'cash' })));
  expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1);
  expect(attempts.filter((a) => a.status === 'rejected').every((a) => a.reason.status === 400)).toBe(true);
  expect(await Payment.countDocuments({ voucherId: voucher._id })).toBe(1);
});
