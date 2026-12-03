'use strict';

const express = require('express');
const Exam = require('../models/Exam');
const Mark = require('../models/Mark');
const Student = require('../models/Student');
const Section = require('../models/Section');
const { validate } = require('../middleware/validate');
const { requireRole } = require('../middleware/authenticate');
const schemas = require('../validation/schemas');
const { allowedStudentIds, assertSectionAccess, assertStudentAccess, teacherSectionIds } = require('../services/scope');
const { saveMarks, reportCard } = require('../services/resultService');
const { reportCardPdf } = require('../services/pdfService');
const { notFound, forbidden } = require('../utils/httpError');

const router = express.Router();

/** Exams a user may see: admin all; teacher their classes; parent/student their children's classes. */
async function visibleClassIds(user) {
  if (user.role === 'admin') return null;
  if (user.role === 'teacher') return Section.find({ _id: { $in: await teacherSectionIds(user) } }).distinct('classId');
  return Student.find({ _id: { $in: await allowedStudentIds(user) } }).distinct('classId');
}

router.get('/exams', async (req, res) => {
  const classIds = await visibleClassIds(req.user);
  const filter = classIds ? { classId: { $in: classIds } } : {};
  res.json({ data: await Exam.find(filter).populate('classId', 'name').sort({ createdAt: -1 }).limit(100).lean() });
});

router.post('/exams', requireRole('admin'), validate({ body: schemas.exam }), async (req, res) => {
  res.status(201).json({ data: await Exam.create(req.valid.body) });
});

// Marks-entry sheet: the section's students with whatever marks already exist.
router.get('/exams/:id/sheet', requireRole('admin', 'teacher'), validate({ params: schemas.id, query: schemas.sheetQuery }), async (req, res) => {
  const { sectionId } = req.valid.query;
  await assertSectionAccess(req.user, sectionId);
  const exam = await Exam.findById(req.valid.params.id).lean();
  if (!exam) throw notFound('Exam not found');
  const [students, marks] = await Promise.all([
    Student.find({ sectionId, status: 'active', classId: exam.classId }).select('grNumber name').sort({ grNumber: 1 }).lean(),
    Mark.find({ examId: exam._id, sectionId }).lean(),
  ]);
  const byStudent = new Map(marks.map((m) => [String(m.studentId), m]));
  res.json({ exam, students: students.map((s) => ({ ...s, subjects: byStudent.get(String(s._id))?.subjects || null })) });
});

router.put('/exams/:id/marks', requireRole('admin', 'teacher'), validate({ params: schemas.id, body: schemas.marks }), async (req, res) => {
  if (req.user.role === 'teacher') {
    const students = await Student.find({ _id: { $in: req.valid.body.records.map((r) => r.studentId) } }).select('sectionId').lean();
    const mine = (await teacherSectionIds(req.user)).map(String);
    if (students.some((s) => !mine.includes(String(s.sectionId)))) throw forbidden('You can only enter marks for your own classes');
  }
  res.json(await saveMarks({ examId: req.valid.params.id, records: req.valid.body.records, enteredBy: req.user.id }));
});

// Merit list with positions.
router.get('/exams/:id/results', requireRole('admin', 'teacher'), validate({ params: schemas.id, query: schemas.resultsQuery }), async (req, res) => {
  const { sectionId } = req.valid.query;
  if (sectionId) await assertSectionAccess(req.user, sectionId);
  else if (req.user.role === 'teacher') throw forbidden('Choose one of your sections');
  const filter = { examId: req.valid.params.id, ...(sectionId ? { sectionId } : {}) };
  const data = await Mark.find(filter).populate('studentId', 'name grNumber').sort({ position: 1, 'studentId.name': 1 }).lean();
  res.json({ data });
});

router.get('/report-card/:examId/:studentId', validate({ params: schemas.reportCardParams }), async (req, res) => {
  await assertStudentAccess(req.user, req.valid.params.studentId);
  res.json(await reportCard(req.valid.params.examId, req.valid.params.studentId));
});

router.get('/report-card/:examId/:studentId/pdf', validate({ params: schemas.reportCardParams }), async (req, res) => {
  await assertStudentAccess(req.user, req.valid.params.studentId);
  const card = await reportCard(req.valid.params.examId, req.valid.params.studentId);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="report-card-${card.student.grNumber}.pdf"`);
  reportCardPdf(card).pipe(res);
});

// A student's own results across exams.
router.get('/student/:id', validate({ params: schemas.id }), async (req, res) => {
  await assertStudentAccess(req.user, req.valid.params.id);
  res.json({ data: await Mark.find({ studentId: req.valid.params.id }).populate('examId', 'name term').sort({ createdAt: -1 }).lean() });
});

module.exports = router;
