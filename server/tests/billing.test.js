'use strict';

const { startWorld, stopWorld, loginAs } = require('./helpers/world');

let w;
let admin;
const PAST_DUE = '2026-01-10'; // long past, so late-fee rules are active

beforeAll(async () => {
  w = await startWorld();
  admin = await loginAs(w.app, 'admin');
});
afterAll(stopWorld);

const generate = (body) => admin.post('/api/vouchers/generate').send(body);
const voucherOf = async (student, month) => (await w.models.Voucher.findOne({ studentId: student._id, month }).lean());
const ledgerOf = async (id) => (await admin.get(`/api/vouchers/${id}`)).body.data;

describe('voucher generation', () => {
  test('bills every active student once, with sibling discount on the younger sibling only', async () => {
    const res = await generate({ month: '2026-01', dueDate: PAST_DUE });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ created: 6, alreadyIssued: 0 });

    const ali = await voucherOf(w.students.ali, '2026-01');
    const sara = await voucherOf(w.students.sara, '2026-01');
    expect(ali).toMatchObject({ subtotal: 5000, discount: 0, voucherNo: 'VCH-202601-GR1' });
    expect(sara).toMatchObject({ subtotal: 5500, discount: 450 }); // 10% of Rs 4,500 tuition
  });

  test('running generation twice never bills anyone twice', async () => {
    const again = await generate({ month: '2026-01', dueDate: PAST_DUE });
    expect(again.body).toMatchObject({ created: 0, alreadyIssued: 6 });
    expect(await w.models.Voucher.countDocuments({ month: '2026-01' })).toBe(6);
  });

  test('MongoDB itself rejects a duplicate student+month voucher', async () => {
    const Voucher = w.models.Voucher;
    const original = await voucherOf(w.students.ali, '2026-01');
    await expect(Voucher.collection.insertOne({ ...original, _id: undefined, voucherNo: 'VCH-OTHER' })).rejects.toMatchObject({ code: 11000 });
  });

  test('students who left are not billed, scholarships reduce the voucher', async () => {
    await w.models.Student.updateOne({ _id: w.students.noor._id }, { status: 'left' });
    await w.models.Discount.create({ studentId: w.students.zoya._id, label: 'Merit 50%', percent: 50, validFrom: '2026-02' });
    const res = await generate({ month: '2026-02', dueDate: '2026-02-10' });
    expect(res.body.created).toBe(5);
    expect(await voucherOf(w.students.noor, '2026-02')).toBeNull();
    expect(await voucherOf(w.students.zoya, '2026-02')).toMatchObject({ subtotal: 5000, discount: 2500 });
  });

  test('only admins can generate; bad input is rejected', async () => {
    const parent = await loginAs(w.app, 'khanparent');
    expect((await parent.post('/api/vouchers/generate').send({ month: '2026-03' })).status).toBe(403);
    expect((await generate({ month: '03-2026' })).status).toBe(400);
  });
});

describe('payments and the ledger', () => {
  let voucher;
  beforeAll(async () => { voucher = await voucherOf(w.students.omar, '2026-01'); }); // Rs 5,000, long overdue

  test('a Rs 3,500 payment on a Rs 5,000 voucher leaves exactly Rs 1,500 (plus the late fee that applies after the due date)', async () => {
    // Use a voucher that is not yet due so the late fee does not apply.
    const Voucher = w.models.Voucher;
    const fresh = await Voucher.create({ voucherNo: 'VCH-TEST-5000', studentId: w.students.hamza._id, month: '2099-01', dueDate: new Date('2099-01-10T23:59:59.999Z'), items: [{ name: 'Tuition Fee', amount: 5000 }], subtotal: 5000, discount: 0, lateFeeAmount: 500 });
    const res = await admin.post('/api/payments').send({ voucherId: String(fresh._id), amount: 3500, method: 'cash' });
    expect(res.status).toBe(201);
    expect(res.body.ledger).toMatchObject({ payable: 5000, paid: 3500, remaining: 1500, status: 'partial' });
    expect((await ledgerOf(fresh._id)).remaining).toBe(1500);
  });

  test('late fee appears on an overdue voucher and is part of what must be paid', async () => {
    const before = await ledgerOf(voucher._id);
    expect(before).toMatchObject({ lateFee: 500, payable: 5500, remaining: 5500, isOverdue: true, status: 'unpaid' });
    const res = await admin.post('/api/payments').send({ voucherId: String(voucher._id), amount: 5500, method: 'bank', reference: 'TXN1' });
    expect(res.body.ledger).toMatchObject({ remaining: 0, status: 'paid' });
  });

  test('cannot pay more than remaining, or pay a paid voucher', async () => {
    const other = await voucherOf(w.students.zoya, '2026-01');
    const over = await admin.post('/api/payments').send({ voucherId: String(other._id), amount: 999999, method: 'cash' });
    expect(over.status).toBe(400);
    expect(over.body.error.details.remaining).toBeGreaterThan(0);
    const paid = await admin.post('/api/payments').send({ voucherId: String(voucher._id), amount: 100, method: 'cash' });
    expect(paid.status).toBe(400);
  });

  test('fractional or negative amounts are rejected (whole rupees only)', async () => {
    const v = await voucherOf(w.students.zoya, '2026-01');
    for (const amount of [100.5, -5, 0]) {
      expect((await admin.post('/api/payments').send({ voucherId: String(v._id), amount, method: 'cash' })).status).toBe(400);
    }
  });

  test('two simultaneous payments cannot overpay: exactly one succeeds', async () => {
    const v = await voucherOf(w.students.hamza, '2026-01'); // Rs 5,000 + Rs 500 late = Rs 5,500
    const attempts = await Promise.all([1, 2].map(() => admin.post('/api/payments').send({ voucherId: String(v._id), amount: 3000, method: 'cash' })));
    expect(attempts.map((r) => r.status).sort()).toEqual([201, 400]);
    expect((await ledgerOf(v._id)).remaining).toBe(2500);
  });

  test('the same idempotency key records one payment even when submitted twice', async () => {
    const v = await voucherOf(w.students.ali, '2026-01');
    const body = { voucherId: String(v._id), amount: 1000, method: 'cash', idempotencyKey: 'form-123' };
    const first = await admin.post('/api/payments').send(body);
    const second = await admin.post('/api/payments').send(body);
    expect([first.status, second.status]).toEqual([201, 200]);
    expect(second.body.replayed).toBe(true);
    expect(await w.models.Payment.countDocuments({ voucherId: v._id })).toBe(1);
  });

  test('the ledger is derived from payment records: a stored balance never exists', async () => {
    const v = await w.models.Voucher.findOne({ voucherNo: 'VCH-202601-GR1' }).lean();
    expect(Object.keys(v)).not.toEqual(expect.arrayContaining(['paid', 'remaining', 'balance', 'status']));
  });

  test('defaulters list is live and ordered by what is owed', async () => {
    const res = await admin.get('/api/vouchers/defaulters');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    const owed = res.body.data.map((d) => d.outstanding);
    expect([...owed].sort((a, b) => b - a)).toEqual(owed);
    const hamza = res.body.data.find((d) => d.student.grNumber === 'GR5');
    expect(hamza.outstanding).toBeGreaterThan(0);

    // Settle one defaulter completely and they leave the list at once.
    const v = await voucherOf(w.students.hamza, '2026-01');
    const left = (await ledgerOf(v._id)).remaining;
    await admin.post('/api/payments').send({ voucherId: String(v._id), amount: left, method: 'cash' });
    const afterwards = await admin.get('/api/vouchers/defaulters');
    const stillThere = afterwards.body.data.find((d) => d.student.grNumber === 'GR5');
    expect(stillThere?.vouchers.map((x) => x.voucherNo) || []).not.toContain('VCH-202601-GR5');
  });

  test('mongo aggregation and the pure JS ledger agree for every voucher', async () => {
    const { computeLedger } = require('../src/services/money');
    const { allVouchers } = require('../src/services/ledger');
    const Payment = w.models.Payment;
    const asOf = new Date();
    const all = await allVouchers({}, asOf);
    for (const v of all) {
      const payments = await Payment.find({ voucherId: v._id }).select('amount paidAt').lean();
      const js = computeLedger(v, payments, asOf);
      expect({ paid: v.paid, lateFee: v.lateFee, payable: v.payable, remaining: v.remaining, status: v.status }).toEqual({ paid: js.paid, lateFee: js.lateFee, payable: js.payable, remaining: js.remaining, status: js.status });
    }
  });
});

describe('wallet sandbox', () => {
  test('a parent can pay their own child with JazzCash; declined numbers move no money', async () => {
    const parent = await loginAs(w.app, 'khanparent');
    const v = await voucherOf(w.students.sara, '2026-02');
    const declined = await parent.post('/api/payments').send({ voucherId: String(v._id), amount: 1000, method: 'jazzcash', payerMobile: '03000000000' });
    expect(declined.status).toBe(400);
    const ok = await parent.post('/api/payments').send({ voucherId: String(v._id), amount: 1000, method: 'jazzcash', payerMobile: '03001234567' });
    expect(ok.status).toBe(201);
    expect(await w.models.Payment.find({ voucherId: v._id })).toHaveLength(1);
  });

  test('a parent cannot pay by cash, or pay another family\'s voucher', async () => {
    const parent = await loginAs(w.app, 'khanparent');
    const mine = await voucherOf(w.students.ali, '2026-02');
    const theirs = await voucherOf(w.students.omar, '2026-02');
    expect((await parent.post('/api/payments').send({ voucherId: String(mine._id), amount: 500, method: 'cash' })).status).toBe(403);
    expect((await parent.post('/api/payments').send({ voucherId: String(theirs._id), amount: 500, method: 'jazzcash', payerMobile: '03001234567' })).status).toBe(403);
  });
});
