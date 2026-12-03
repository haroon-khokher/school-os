'use strict';

const express = require('express');
const multer = require('multer');
const Student = require('../models/Student');
const { validate } = require('../middleware/validate');
const { requireRole } = require('../middleware/authenticate');
const schemas = require('../validation/schemas');
const { allowedStudentIds, assertStudentAccess } = require('../services/scope');
const { importStudents, buildTemplate } = require('../services/importService');
const { pageOf, paginationOf } = require('../services/ledger');
const { badRequest, notFound } = require('../utils/httpError');
const { broadcast } = require('../services/realtime');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const POPULATE = [{ path: 'classId', select: 'name' }, { path: 'sectionId', select: 'name' }];

router.get('/', validate({ query: schemas.listStudents }), async (req, res) => {
  const { search, status, classId, sectionId, ...paging } = req.valid.query;
  const pg = pageOf(paging.page, paging.limit);
  const filter = { status: status || 'active' };
  if (classId) filter.classId = classId;
  if (sectionId) filter.sectionId = sectionId;
  if (search) { const rx = new RegExp(escapeRegex(search), 'i'); filter.$or = [{ name: rx }, { grNumber: rx }, { fatherName: rx }]; }
  const ids = await allowedStudentIds(req.user);
  if (ids) filter._id = { $in: ids };

  const [data, total] = await Promise.all([
    Student.find(filter).populate(POPULATE).sort({ classId: 1, sectionId: 1, grNumber: 1 }).skip(pg.skip).limit(pg.limit).lean(),
    Student.countDocuments(filter),
  ]);
  res.json({ data, pagination: paginationOf(pg, total) });
});

router.get('/next-gr', requireRole('admin'), async (req, res) => {
  const students = await Student.find({ grNumber: /^GR\d+$/i }).select('grNumber').lean();
  let nextNumber = 1001;
  for (const student of students) {
    const match = /^GR(\d+)$/i.exec(student.grNumber);
    if (match) nextNumber = Math.max(nextNumber, Number(match[1]) + 1);
  }
  res.json({ data: { grNumber: `GR${nextNumber}` } });
});

router.get('/import-template', requireRole('admin'), async (req, res) => {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="student-import-template.xlsx"');
  res.send(Buffer.from(await buildTemplate()));
});

router.post('/import', requireRole('admin'), upload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('Choose an .xlsx or .csv file to import');
  res.json(await importStudents(req.file));
});

router.get('/:id', validate({ params: schemas.id }), async (req, res) => {
  await assertStudentAccess(req.user, req.valid.params.id);
  const student = await Student.findById(req.valid.params.id).populate(POPULATE).lean();
  if (!student) throw notFound('Student not found');
  res.json({ data: student });
});

router.post('/', requireRole('admin'), validate({ body: schemas.student }), async (req, res) => {
  const d = req.valid.body;
  const grNumber = d.grNumber.trim().toUpperCase();
  const existing = await Student.findOne({ grNumber }).select('_id').lean();
  if (existing) {
    return res.status(409).json({ error: { message: `GR number ${grNumber} already exists. Choose a different GR number.`, details: { grNumber: grNumber } } });
  }
  const student = await Student.create({ ...d, grNumber, siblingGroupId: `FAM-${d.guardianPhone.slice(-10)}` });
  broadcast('students:changed');
  res.status(201).json({ data: student });
});

router.put('/:id', requireRole('admin'), validate({ params: schemas.id, body: schemas.student }), async (req, res) => {
  const d = req.valid.body;
  const grNumber = d.grNumber.trim().toUpperCase();
  const duplicate = await Student.findOne({ grNumber, _id: { $ne: req.valid.params.id } }).select('_id').lean();
  if (duplicate) {
    return res.status(409).json({ error: { message: `GR number ${grNumber} already exists. Choose a different GR number.`, details: { grNumber } } });
  }
  const student = await Student.findByIdAndUpdate(req.valid.params.id, { ...d, grNumber, siblingGroupId: `FAM-${d.guardianPhone.slice(-10)}` }, { returnDocument: 'after', runValidators: true });
  if (!student) throw notFound('Student not found');
  broadcast('students:changed');
  res.json({ data: student });
});

// Students are never deleted: their vouchers and payments must stay in the ledger. They are marked as left.
router.delete('/:id', requireRole('admin'), validate({ params: schemas.id }), async (req, res) => {
  const student = await Student.findByIdAndUpdate(req.valid.params.id, { status: 'left' }, { returnDocument: 'after' });
  if (!student) throw notFound('Student not found');
  broadcast('students:changed');
  res.json({ message: 'Student marked as left' });
});

module.exports = router;
