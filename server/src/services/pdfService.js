'use strict';

const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { formatRs } = require('./money');
const { SCHOOL_NAME } = require('../config/school');

const INK = '#1e293b';
const MUTED = '#64748b';
const ACCENT = '#53389E';
const LINE = '#e2e8f0';

const newDocument = () => new PDFDocument({ size: 'A4', margin: 40, info: { Title: SCHOOL_NAME, Author: SCHOOL_NAME } });
const dayText = (d) => new Date(d).toISOString().slice(0, 10);

function header(doc, title, subtitle) {
  doc.rect(0, 0, doc.page.width, 78).fill(ACCENT);
  doc.fillColor('#fff').fontSize(20).font('Helvetica-Bold').text(SCHOOL_NAME, 40, 24);
  doc.fontSize(10).font('Helvetica').text(subtitle, 40, 50);
  doc.fillColor('#fff').fontSize(14).font('Helvetica-Bold').text(title, 0, 30, { align: 'right', width: doc.page.width - 40 });
  doc.fillColor(INK).font('Helvetica');
  doc.y = 100;
}

function keyValue(doc, pairs, x = 40, width = 515) {
  const colWidth = width / 2;
  const startY = doc.y; // measured once: doc.text() moves doc.y, which must not shift the next cell
  pairs.forEach(([key, value], i) => {
    const cx = x + (i % 2) * colWidth;
    const cy = startY + Math.floor(i / 2) * 34;
    doc.fontSize(8).fillColor(MUTED).text(key.toUpperCase(), cx, cy, { width: colWidth - 10 });
    doc.fontSize(11).fillColor(INK).text(String(value ?? '-'), cx, cy + 11, { width: colWidth - 10 });
  });
  doc.y = startY + Math.ceil(pairs.length / 2) * 34 + 6;
}

function tableRow(doc, left, right, { bold = false, color = INK } = {}) {
  const y = doc.y;
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(11).fillColor(color);
  doc.text(left, 40, y, { width: 360 });
  doc.text(right, 400, y, { width: 155, align: 'right' });
  doc.moveTo(40, y + 18).lineTo(555, y + 18).strokeColor(LINE).stroke();
  doc.y = y + 24;
}

/** Draw a QR code as vector squares (fast, crisp, no image encoding). */
function drawQr(doc, text, x, y, size) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const cell = size / modules.size;
  for (let row = 0; row < modules.size; row += 1) {
    for (let col = 0; col < modules.size; col += 1) {
      if (modules.get(row, col)) doc.rect(x + col * cell, y + row * cell, cell + 0.2, cell + 0.2);
    }
  }
  doc.fill(INK);
}

/** One voucher page. `v` is a voucher with derived ledger fields (see services/ledger.js). */
function drawVoucher(doc, v) {
  const s = v.studentId;
  header(doc, 'FEE VOUCHER', `Monthly fee voucher for ${v.month}`);
  keyValue(doc, [
    ['Voucher No', v.voucherNo], ['Due date', dayText(v.dueDate)],
    ['Student', s.name], ['GR number', s.grNumber],
    ['Class / Section', `${s.classId?.name || '-'} / ${s.sectionId?.name || '-'}`], ['Guardian', s.guardianName || s.fatherName || '-'],
  ]);
  doc.moveDown(0.5);

  v.items.forEach((item) => tableRow(doc, item.name, formatRs(item.amount)));
  tableRow(doc, 'Subtotal', formatRs(v.subtotal), { bold: true });
  (v.discountBreakdown || []).forEach((d) => tableRow(doc, d.label, `- ${formatRs(d.amount)}`, { color: '#047857' }));
  if (v.lateFee > 0) tableRow(doc, 'Late fee (unpaid after due date)', formatRs(v.lateFee), { color: '#b91c1c' });
  tableRow(doc, 'Total payable', formatRs(v.payable), { bold: true });
  tableRow(doc, 'Paid so far', formatRs(v.paid));
  tableRow(doc, 'REMAINING', formatRs(v.remaining), { bold: true, color: v.remaining ? '#b91c1c' : '#047857' });

  if (v.lateFeeAmount > 0 && v.lateFee === 0 && v.remaining > 0) {
    doc.moveDown(0.5).fontSize(9).fillColor(MUTED)
      .text(`A late fee of ${formatRs(v.lateFeeAmount)} is added if the fee is not paid by ${dayText(v.dueDate)}.`, 40);
  }
  const y = Math.max(doc.y + 20, 560);
  drawQr(doc, v.voucherNo, 440, y, 110);
  doc.fontSize(9).fillColor(MUTED).text('Scan at the counter or quote the voucher', 40, y + 10, { width: 380 })
    .text('number in your bank transfer narration.', 40, y + 24, { width: 380 })
    .fontSize(12).fillColor(INK).font('Helvetica-Bold').text(v.voucherNo, 40, y + 50);
  doc.font('Helvetica');
}

/** Many vouchers in one PDF (the whole school's monthly run) - one voucher per page. */
function voucherPdf(vouchers) {
  const doc = newDocument();
  vouchers.forEach((voucher, i) => {
    if (i > 0) doc.addPage();
    drawVoucher(doc, voucher);
  });
  doc.end();
  return doc;
}

function receiptPdf({ payment, voucher, ledger }) {
  const doc = newDocument();
  const s = voucher.studentId;
  header(doc, 'PAYMENT RECEIPT', `Receipt ${payment.receiptNo}`);
  keyValue(doc, [
    ['Receipt No', payment.receiptNo], ['Paid on', dayText(payment.paidAt)],
    ['Student', s.name], ['GR number', s.grNumber],
    ['Voucher', voucher.voucherNo], ['Method', String(payment.method).toUpperCase()],
  ]);
  doc.moveDown(0.5);
  tableRow(doc, 'Amount received', formatRs(payment.amount), { bold: true, color: '#047857' });
  tableRow(doc, 'Voucher payable', formatRs(ledger.payable));
  tableRow(doc, 'Total paid so far', formatRs(ledger.paid));
  tableRow(doc, 'Remaining', formatRs(ledger.remaining), { bold: true, color: ledger.remaining ? '#b91c1c' : '#047857' });
  doc.moveDown().fontSize(9).fillColor(MUTED).text('This is a computer generated receipt.', 40);
  doc.end();
  return doc;
}

function reportCardPdf({ exam, student, mark, classSize }) {
  const doc = newDocument();
  header(doc, 'REPORT CARD', `${exam.name}${exam.term ? ` - ${exam.term}` : ''}`);
  keyValue(doc, [
    ['Student', student.name], ['GR number', student.grNumber],
    ['Class / Section', `${student.classId?.name || '-'} / ${student.sectionId?.name || '-'}`], ['Father', student.fatherName || '-'],
  ]);
  doc.moveDown(0.5);
  const y0 = doc.y;
  doc.rect(40, y0, 515, 22).fill('#f1f5f9').fillColor(INK).font('Helvetica-Bold').fontSize(10);
  doc.text('Subject', 48, y0 + 6).text('Total', 330, y0 + 6, { width: 70, align: 'right' })
    .text('Obtained', 410, y0 + 6, { width: 70, align: 'right' }).text('%', 490, y0 + 6, { width: 56, align: 'right' });
  doc.y = y0 + 28;
  mark.subjects.forEach((sub) => {
    const y = doc.y;
    doc.font('Helvetica').fontSize(11).fillColor(INK).text(sub.name, 48, y, { width: 270 });
    doc.text(String(sub.total), 330, y, { width: 70, align: 'right' }).text(String(sub.obtained), 410, y, { width: 70, align: 'right' })
      .text(`${Math.round((sub.obtained / sub.total) * 100)}`, 490, y, { width: 56, align: 'right' });
    doc.moveTo(40, y + 18).lineTo(555, y + 18).strokeColor(LINE).stroke();
    doc.y = y + 24;
  });
  doc.moveDown();
  keyValue(doc, [
    ['Total marks', `${mark.obtained} / ${mark.total}`], ['Percentage', `${mark.percentage}%`],
    ['Grade', mark.grade], ['Position in class', `${mark.position ?? '-'} of ${classSize}`],
  ]);
  doc.moveDown(3).fontSize(9).fillColor(MUTED).text('Class teacher signature: ____________________          Principal signature: ____________________', 40);
  doc.end();
  return doc;
}

module.exports = { voucherPdf, receiptPdf, reportCardPdf };
