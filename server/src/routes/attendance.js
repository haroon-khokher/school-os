'use strict';

const express = require('express');
const { validate } = require('../middleware/validate');
const { requireRole } = require('../middleware/authenticate');
const schemas = require('../validation/schemas');
const { assertSectionAccess, assertStudentAccess } = require('../services/scope');
const attendance = require('../services/attendanceService');
const { sendAbsenceAlerts } = require('../services/whatsappService');
const { toMonth } = require('../utils/dates');

const router = express.Router();

router.get('/roster', requireRole('admin', 'teacher'), validate({ query: schemas.attendanceRoster }), async (req, res) => {
  const { sectionId, date } = req.valid.query;
  await assertSectionAccess(req.user, sectionId);
  res.json(await attendance.roster(sectionId, date));
});

router.post('/', requireRole('admin', 'teacher'), validate({ body: schemas.attendanceMark }), async (req, res) => {
  const { sectionId, date, records } = req.valid.body;
  await assertSectionAccess(req.user, sectionId);
  const result = await attendance.markSection({ sectionId, date, records, markedBy: req.user.id });
  sendAbsenceAlerts(result.absentStudentIds, date).catch(() => {}); // logged, never blocks the teacher
  res.status(201).json({ date: result.date, saved: result.saved, absent: result.absent });
});

router.get('/summary', requireRole('admin', 'teacher'), validate({ query: schemas.attendanceSummary }), async (req, res) => {
  const { sectionId, month } = req.valid.query;
  await assertSectionAccess(req.user, sectionId);
  res.json(await attendance.sectionSummary(sectionId, month));
});

router.get('/student/:id', validate({ params: schemas.id, query: schemas.attendanceStudent }), async (req, res) => {
  await assertStudentAccess(req.user, req.valid.params.id);
  res.json(await attendance.studentSummary(req.valid.params.id, req.valid.query.month || toMonth(new Date())));
});

module.exports = router;
