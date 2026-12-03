'use strict';

const { Readable } = require('stream');
const ExcelJS = require('exceljs');
const { z } = require('zod');
const Student = require('../models/Student');
const Class = require('../models/Class');
const Section = require('../models/Section');
const { phone } = require('../validation/common');
const { badRequest } = require('../utils/httpError');
const { broadcast } = require('./realtime');

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

/** Spreadsheet header (any spelling) -> our field name. */
const HEADER_FIELDS = {
  grno: 'grNumber', grnumber: 'grNumber', gr: 'grNumber', grnum: 'grNumber',
  name: 'name', studentname: 'name',
  fathername: 'fatherName', father: 'fatherName',
  class: 'className', grade: 'className',
  section: 'sectionName',
  guardianname: 'guardianName', guardian: 'guardianName',
  guardianphone: 'guardianPhone', phone: 'guardianPhone', mobile: 'guardianPhone', contact: 'guardianPhone',
};

const TEMPLATE_HEADERS = ['GR No', 'Name', 'Father Name', 'Class', 'Section', 'Guardian Name', 'Guardian Phone'];

const rowSchema = z.object({
  grNumber: z.string().trim().min(1, 'GR number is required').max(20),
  name: z.string().trim().min(2, 'Student name is required'),
  fatherName: z.string().trim().optional().default(''),
  className: z.string().trim().min(1, 'Class is required'),
  sectionName: z.string().trim().min(1, 'Section is required'),
  guardianName: z.string().trim().optional().default(''),
  guardianPhone: phone,
});

/** "class 1", "Class-1", "1" -> "class1"; "Play Group" -> "playgroup". */
const classKey = (v) => { const k = norm(v); return /^\d+$/.test(k) ? `class${k}` : k; };

const cellText = (cell) => {
  const v = cell?.value;
  if (v && typeof v === 'object') return v.text ?? v.result ?? (v.richText ? v.richText.map((r) => r.text).join('') : '');
  return v == null ? '' : String(v);
};

async function readSheet(file) {
  const workbook = new ExcelJS.Workbook();
  try {
    if (/\.csv$/i.test(file.originalname)) await workbook.csv.read(Readable.from(file.buffer));
    else await workbook.xlsx.load(file.buffer);
  } catch {
    throw badRequest('Could not read the file. Upload an .xlsx or .csv exported from your student sheet.');
  }
  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 2) throw badRequest('The sheet has no student rows');

  const fieldAt = {};
  sheet.getRow(1).eachCell((cell, col) => { const f = HEADER_FIELDS[norm(cellText(cell))]; if (f) fieldAt[col] = f; });
  const found = new Set(Object.values(fieldAt));
  const missing = ['grNumber', 'name', 'className', 'sectionName', 'guardianPhone'].filter((f) => !found.has(f));
  if (missing.length) throw badRequest(`Missing columns: ${missing.join(', ')}. Download the template for the expected headers.`);

  const rows = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const record = {};
    Object.entries(fieldAt).forEach(([col, field]) => { record[field] = cellText(row.getCell(Number(col))); });
    if (Object.values(record).some((v) => String(v).trim())) rows.push({ rowNumber, record });
  });
  return rows;
}

/**
 * Bulk import students from the school's existing sheet. Every row is checked; every row that cannot
 * be imported is reported with its row number and ALL the reasons, and the good rows still import.
 */
async function importStudents(file) {
  const rows = await readSheet(file);
  const [classes, sections] = await Promise.all([Class.find().lean(), Section.find().lean()]);
  const classByKey = new Map(classes.map((c) => [classKey(c.name), c]));
  const sectionByKey = new Map(sections.map((s) => [`${s.classId}:${norm(s.name)}`, s]));
  const existing = new Set((await Student.find({ grNumber: { $in: rows.map((r) => String(r.record.grNumber).trim().toUpperCase()) } }).select('grNumber').lean()).map((s) => s.grNumber));

  const failed = [];
  const valid = [];
  const seenInFile = new Set();

  for (const { rowNumber, record } of rows) {
    const errors = [];
    const parsed = rowSchema.safeParse(record);
    if (!parsed.success) parsed.error.issues.forEach((i) => errors.push(`${i.path[0]}: ${i.message}`));

    const data = parsed.success ? parsed.data : null;
    const gr = String(record.grNumber || '').trim().toUpperCase();
    if (gr && existing.has(gr)) errors.push(`grNumber: ${gr} already exists`);
    if (gr && seenInFile.has(gr)) errors.push(`grNumber: ${gr} appears twice in this file`);
    if (gr) seenInFile.add(gr);

    const cls = classByKey.get(classKey(record.className));
    if (record.className && !cls) errors.push(`className: class "${record.className}" does not exist`);
    const section = cls ? sectionByKey.get(`${cls._id}:${norm(record.sectionName)}`) : null;
    if (cls && record.sectionName && !section) errors.push(`sectionName: section "${record.sectionName}" does not exist in ${cls.name}`);

    if (errors.length) { failed.push({ row: rowNumber, grNumber: gr, name: String(record.name || ''), errors }); continue; }
    valid.push({
      grNumber: gr, name: data.name, fatherName: data.fatherName, classId: cls._id, sectionId: section._id,
      guardianName: data.guardianName, guardianPhone: data.guardianPhone,
      siblingGroupId: `FAM-${data.guardianPhone.slice(-10)}`,
    });
  }

  let imported = 0;
  if (valid.length) {
    try {
      imported = (await Student.insertMany(valid, { ordered: false })).length;
    } catch (err) {
      if (!err.writeErrors && !err.insertedDocs) throw err;
      imported = err.insertedDocs?.length ?? 0;
      (err.writeErrors || []).forEach((w) => failed.push({ row: null, grNumber: valid[w.index]?.grNumber, name: valid[w.index]?.name, errors: ['grNumber: already exists'] }));
    }
  }
  broadcast('students:changed');
  return { totalRows: rows.length, imported, failedCount: failed.length, failed };
}

async function buildTemplate() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Students');
  sheet.addRow(TEMPLATE_HEADERS).font = { bold: true };
  sheet.addRow(['GR9001', 'Ayesha Khan', 'Imran Khan', 'Class 5', 'A', 'Imran Khan', '0300-1234567']);
  sheet.columns.forEach((c) => { c.width = 18; });
  return workbook.xlsx.writeBuffer();
}

module.exports = { importStudents, buildTemplate, TEMPLATE_HEADERS };
