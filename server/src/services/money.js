'use strict';

/**
 * Pure money rules. No database access, so every rule can be unit tested.
 * All amounts are whole rupees (integers).
 */

const sum = (list, pick = (x) => x) => list.reduce((total, item) => total + pick(item), 0);

/**
 * Derive everything owed on a voucher from its payment records.
 *
 * - base      = subtotal - discount
 * - late fee  = voucher.lateFeeAmount, applied only when the base fee was NOT fully paid by the due date
 * - payable   = base + late fee
 * - remaining = payable - sum(payments)
 *
 * Example: Rs 5,000 voucher, Rs 3,500 paid  ->  remaining is exactly Rs 1,500.
 */
function computeLedger(voucher, payments, asOf = new Date()) {
  const base = voucher.subtotal - voucher.discount;
  const paid = sum(payments, (p) => p.amount);
  const paidByDue = sum(payments.filter((p) => p.paidAt <= voucher.dueDate), (p) => p.amount);
  const lateFee = asOf > voucher.dueDate && paidByDue < base ? voucher.lateFeeAmount : 0;
  const payable = base + lateFee;
  const remaining = Math.max(0, payable - paid);
  const status = remaining === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
  return { base, paid, lateFee, payable, remaining, status, isOverdue: remaining > 0 && asOf > voucher.dueDate };
}

/** Sibling + scholarship discounts for one student's voucher. Never exceeds the subtotal. */
function calculateDiscount({ items, tuitionHead, isSibling, siblingPercent, scholarships }) {
  const subtotal = sum(items, (i) => i.amount);
  const tuition = sum(items.filter((i) => i.name === tuitionHead), (i) => i.amount);
  const breakdown = [];

  if (isSibling && siblingPercent > 0) {
    breakdown.push({ label: `Sibling discount (${siblingPercent}%)`, amount: Math.round((tuition * siblingPercent) / 100) });
  }
  for (const s of scholarships) {
    const amount = s.percent > 0 ? Math.round((subtotal * s.percent) / 100) : s.amount;
    breakdown.push({ label: s.label, amount });
  }

  let remainingCap = subtotal;
  const capped = breakdown.map((line) => {
    const amount = Math.min(line.amount, remainingCap);
    remainingCap -= amount;
    return { ...line, amount };
  }).filter((line) => line.amount > 0);

  return { subtotal, discount: sum(capped, (l) => l.amount), breakdown: capped };
}

/** VCH-202611-GR8491: stable, human readable, and what the bank statement must quote. */
function voucherNumber(month, grNumber) {
  return `VCH-${month.replace('-', '')}-${String(grNumber).replace(/[^0-9A-Za-z]/g, '').toUpperCase()}`;
}

const VOUCHER_NO_PATTERN = /VCH-\d{6}-[A-Z0-9]+/i;

const formatRs = (n) => `Rs ${Number(n).toLocaleString('en-PK')}`;

module.exports = { computeLedger, calculateDiscount, voucherNumber, VOUCHER_NO_PATTERN, formatRs, sum };
