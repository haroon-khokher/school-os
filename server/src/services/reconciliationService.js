'use strict';

const crypto = require('crypto');
const { Readable } = require('stream');
const ExcelJS = require('exceljs');
const Voucher = require('../models/Voucher');
const BankRow = require('../models/BankRow');
const { VOUCHER_NO_PATTERN } = require('./money');
const { recordPayment } = require('./paymentService');
const { badRequest } = require('../utils/httpError');

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const FIELD_ALIASES = {
  bankRef: ['bankref', 'reference', 'ref', 'refno', 'transactionid', 'txnid', 'utr'],
  narration: ['narration', 'description', 'details', 'remarks', 'particulars'],
  amount: ['amount', 'credit', 'deposit', 'creditamount'],
  date: ['date', 'transactiondate', 'valuedate', 'txndate'],
};

const cellText = (cell) => {
  const v = cell?.value;
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === 'object') return String(v.text ?? v.result ?? '');
  return v == null ? '' : String(v);
};

async function readStatement(file) {
  const workbook = new ExcelJS.Workbook();
  try {
    if (/\.xlsx$/i.test(file.originalname)) await workbook.xlsx.load(file.buffer);
    else await workbook.csv.read(Readable.from(file.buffer));
  } catch {
    throw badRequest('Could not read the bank statement. Upload the bank CSV (or .xlsx).');
  }
  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 2) throw badRequest('The statement has no rows');

  const columnOf = {};
  sheet.getRow(1).eachCell((cell, col) => {
    const key = norm(cellText(cell));
    for (const [field, aliases] of Object.entries(FIELD_ALIASES)) if (aliases.includes(key) && !columnOf[field]) columnOf[field] = col;
  });
  if (!columnOf.bankRef || !columnOf.amount) throw badRequest('The statement needs a reference column and an amount column');

  const rows = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const get = (f) => (columnOf[f] ? cellText(row.getCell(columnOf[f])).trim() : '');
    if (!get('bankRef') && !get('amount')) return;
    rows.push({ rowNumber, bankRef: get('bankRef'), narration: get('narration'), amount: Number(get('amount').replace(/[^\d.-]/g, '')), date: get('date') });
  });
  return rows;
}

/** Decide what a statement row is. Returns the BankRow fields; never throws for bad data. */
async function classify(row) {
  const base = { bankRef: row.bankRef, narration: row.narration, amount: Number.isFinite(row.amount) ? row.amount : 0, date: row.date ? new Date(row.date) : undefined };
  if (!row.bankRef) return { ...base, bankRef: `NOREF-${crypto.randomBytes(4).toString('hex')}`, status: 'unmatched', reason: 'Row has no bank reference' };
  if (!Number.isInteger(row.amount) || row.amount <= 0) return { ...base, status: 'unmatched', reason: 'Amount is not a positive whole-rupee credit' };

  const voucherNo = (`${row.narration} ${row.bankRef}`.match(VOUCHER_NO_PATTERN) || [])[0]?.toUpperCase();
  if (!voucherNo) return { ...base, status: 'unmatched', reason: 'No voucher number found in the narration' };
  const voucher = await Voucher.findOne({ voucherNo }).select('_id').lean();
  if (!voucher) return { ...base, voucherNo, status: 'unmatched', reason: `Voucher ${voucherNo} does not exist` };
  return { ...base, voucherNo, voucherId: voucher._id, status: 'matched', reason: '' };
}

/** Post the matched row as a bank payment. If the money rules refuse it, the row goes to human review. */
async function applyRow(rowDoc, recordedBy) {
  try {
    const { payment } = await recordPayment({
      voucherId: rowDoc.voucherId, amount: rowDoc.amount, method: 'bank', reference: rowDoc.bankRef,
      source: 'bank-reconciliation', idempotencyKey: `bank:${rowDoc.bankRef}`, recordedBy, paidAt: rowDoc.date || new Date(),
    });
    return { status: 'matched', paymentId: payment._id, reason: '' };
  } catch (err) {
    if (err.status && err.status < 500) return { status: 'review', reason: err.message };
    throw err;
  }
}

/**
 * Upload a bank statement: every row quoting a voucher number becomes a payment (once, even if the
 * same statement is uploaded again); everything else is listed for review.
 */
async function reconcileStatement(file, recordedBy) {
  const rows = await readStatement(file);
  const batchId = crypto.randomBytes(4).toString('hex');
  const summary = { batchId, totalRows: rows.length, matched: 0, review: 0, unmatched: 0, duplicates: 0 };

  for (const row of rows) {
    const fields = await classify(row);
    if (await BankRow.exists({ bankRef: fields.bankRef })) { summary.duplicates += 1; continue; }
    if (fields.status === 'matched') Object.assign(fields, await applyRow(fields, recordedBy));
    await BankRow.create({ ...fields, batchId });
    summary[fields.status] += 1;
  }
  return summary;
}

/** Resolve an unmatched / review row by pointing it at a voucher manually. */
async function matchManually(rowId, voucherNo, recordedBy) {
  const row = await BankRow.findById(rowId);
  if (!row) throw badRequest('Bank row not found');
  if (row.status === 'matched') throw badRequest('This row is already matched');
  const voucher = await Voucher.findOne({ voucherNo: voucherNo.toUpperCase() }).select('_id voucherNo').lean();
  if (!voucher) throw badRequest(`Voucher ${voucherNo} does not exist`);

  Object.assign(row, { voucherNo: voucher.voucherNo, voucherId: voucher._id });
  Object.assign(row, await applyRow(row, recordedBy));
  await row.save();
  return row;
}

module.exports = { reconcileStatement, matchManually };
