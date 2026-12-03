'use strict';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

/** "2026-11-10" -> Date at 23:59:59.999 UTC, so paying on the due date is still on time. */
const endOfDay = (day) => new Date(`${day}T23:59:59.999Z`);
const startOfDay = (day) => new Date(`${day}T00:00:00.000Z`);
const toDay = (date) => date.toISOString().slice(0, 10);
const toMonth = (date) => date.toISOString().slice(0, 7);
const dueDateFor = (month, dueDay) => endOfDay(`${month}-${String(dueDay).padStart(2, '0')}`);

function addMonths(month, delta) {
  const [y, m] = month.split('-').map(Number);
  return toMonth(new Date(Date.UTC(y, m - 1 + delta, 1)));
}

function lastMonths(count, fromMonth = toMonth(new Date())) {
  return Array.from({ length: count }, (_, i) => addMonths(fromMonth, i - count + 1));
}

module.exports = { DAY_RE, MONTH_RE, endOfDay, startOfDay, toDay, toMonth, dueDateFor, addMonths, lastMonths };
