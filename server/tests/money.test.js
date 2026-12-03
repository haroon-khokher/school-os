'use strict';

const { computeLedger, calculateDiscount, voucherNumber, VOUCHER_NO_PATTERN } = require('../src/services/money');
const { rank, scoreSubjects, gradeFor } = require('../src/services/resultService');

const voucher = (over = {}) => ({ subtotal: 5000, discount: 0, lateFeeAmount: 500, dueDate: new Date('2026-11-10T23:59:59.999Z'), ...over });
const pay = (amount, day) => ({ amount, paidAt: new Date(`2026-11-${day}T10:00:00Z`) });
const BEFORE_DUE = new Date('2026-11-05T00:00:00Z');
const AFTER_DUE = new Date('2026-12-01T00:00:00Z');

describe('voucher ledger', () => {
  test('Rs 3,500 paid on a Rs 5,000 voucher leaves exactly Rs 1,500 due', () => {
    const ledger = computeLedger(voucher(), [pay(3500, '05')], BEFORE_DUE);
    expect(ledger).toMatchObject({ paid: 3500, payable: 5000, remaining: 1500, status: 'partial', lateFee: 0 });
  });

  test('nothing paid is unpaid; fully paid is paid', () => {
    expect(computeLedger(voucher(), [], BEFORE_DUE)).toMatchObject({ remaining: 5000, status: 'unpaid', isOverdue: false });
    expect(computeLedger(voucher(), [pay(5000, '08')], AFTER_DUE)).toMatchObject({ remaining: 0, status: 'paid', lateFee: 0 });
  });

  test('late fee is added only when the base fee is unpaid after the due date', () => {
    expect(computeLedger(voucher(), [], AFTER_DUE)).toMatchObject({ lateFee: 500, payable: 5500, remaining: 5500, isOverdue: true });
    expect(computeLedger(voucher(), [pay(3500, '05')], AFTER_DUE)).toMatchObject({ lateFee: 500, remaining: 2000 });
  });

  test('paying on the due day itself is on time', () => {
    expect(computeLedger(voucher(), [pay(5000, '10')], AFTER_DUE).lateFee).toBe(0);
  });

  test('discount reduces the base the late fee rule compares against', () => {
    const v = voucher({ discount: 1000 });
    expect(computeLedger(v, [pay(4000, '09')], AFTER_DUE)).toMatchObject({ lateFee: 0, remaining: 0 });
  });

  test('a 100% scholarship voucher is already paid', () => {
    expect(computeLedger(voucher({ discount: 5000 }), [], AFTER_DUE)).toMatchObject({ payable: 0, remaining: 0, status: 'paid' });
  });
});

describe('discounts', () => {
  const items = [{ name: 'Tuition Fee', amount: 4000 }, { name: 'Exam & Activity Fee', amount: 1000 }];
  const base = { items, tuitionHead: 'Tuition Fee', siblingPercent: 10 };

  test('sibling discount applies to tuition only', () => {
    expect(calculateDiscount({ ...base, isSibling: true, scholarships: [] })).toMatchObject({ subtotal: 5000, discount: 400 });
  });

  test('first child pays full price', () => {
    expect(calculateDiscount({ ...base, isSibling: false, scholarships: [] }).discount).toBe(0);
  });

  test('scholarship percent and fixed amount stack with sibling discount but never exceed the subtotal', () => {
    const result = calculateDiscount({ ...base, isSibling: true, scholarships: [{ label: 'Merit', percent: 50, amount: 0 }, { label: 'Staff', percent: 0, amount: 5000 }] });
    expect(result.discount).toBe(5000);
    expect(result.breakdown.reduce((n, l) => n + l.amount, 0)).toBe(5000);
  });
});

describe('voucher numbers', () => {
  test('are stable and match the bank-statement pattern', () => {
    const no = voucherNumber('2026-11', 'gr-8491');
    expect(no).toBe('VCH-202611-GR8491');
    expect(`Fee payment ${no} thanks`.match(VOUCHER_NO_PATTERN)[0]).toBe(no);
  });
});

describe('results', () => {
  test('grade boundaries', () => {
    expect([95, 90, 89.9, 80, 70, 60, 50, 49.9].map(gradeFor)).toEqual(['A+', 'A+', 'A', 'A', 'B', 'C', 'D', 'F']);
  });

  test('scoreSubjects totals and grades', () => {
    expect(scoreSubjects([{ obtained: 80, total: 100 }, { obtained: 70, total: 100 }])).toEqual({ obtained: 150, total: 200, percentage: 75, grade: 'B' });
  });

  test('positions: ties share a rank and the next rank is skipped', () => {
    const ranks = rank([
      { id: 'a', percentage: 90, obtained: 450 }, { id: 'b', percentage: 85, obtained: 425 },
      { id: 'c', percentage: 85, obtained: 425 }, { id: 'd', percentage: 70, obtained: 350 },
    ]);
    expect(Object.fromEntries(ranks.map((r) => [r.id, r.position]))).toEqual({ a: 1, b: 2, c: 2, d: 4 });
  });
});
