'use strict';

const mongoose = require('mongoose');
const Attendance = require('../models/Attendance');
const Student = require('../models/Student');
const { badRequest } = require('../utils/httpError');
const { toDay } = require('../utils/dates');
const { broadcast } = require('./realtime');

const percentage = (present, total) => (total ? Math.round((present / total) * 1000) / 10 : 0);

/** Students of a section with whatever was already marked for `date`, so the teacher edits one screen. */
async function roster(sectionId, date) {
  const students = await Student.find({ sectionId, status: 'active' }).select('grNumber name').sort({ grNumber: 1 }).lean();
  const marks = await Attendance.find({ sectionId, date }).select('studentId status').lean();
  const byStudent = new Map(marks.map((m) => [String(m.studentId), m.status]));
  return {
    date,
    marked: marks.length > 0,
    students: students.map((s) => ({ ...s, status: byStudent.get(String(s._id)) || null })),
  };
}

/** Mark a whole class in one call. Re-submitting the same day corrects the earlier marks (upsert). */
async function markSection({ sectionId, date, records, markedBy }) {
  if (date > toDay(new Date())) throw badRequest('Attendance cannot be marked for a future date');

  const students = await Student.find({ sectionId, status: 'active' }).select('_id').lean();
  const allowed = new Set(students.map((s) => String(s._id)));
  const strangers = records.filter((r) => !allowed.has(r.studentId));
  if (strangers.length) throw badRequest('Some students are not in this section', { studentIds: strangers.map((r) => r.studentId) });

  const month = date.slice(0, 7);
  await Attendance.bulkWrite(records.map((r) => ({
    updateOne: {
      filter: { studentId: r.studentId, date },
      update: { $set: { sectionId, month, status: r.status, markedBy } },
      upsert: true,
    },
  })));

  const absentIds = records.filter((r) => r.status === 'A').map((r) => r.studentId);
  broadcast('attendance:changed', { studentIds: records.map((r) => r.studentId) });
  return { date, saved: records.length, absent: absentIds.length, absentStudentIds: absentIds };
}

/** Monthly attendance % = present days / (present + absent + leave) marked days. */
function summarise(rows) {
  const present = rows.filter((r) => r.status === 'P').length;
  const absent = rows.filter((r) => r.status === 'A').length;
  const leave = rows.filter((r) => r.status === 'L').length;
  const total = present + absent + leave;
  return { present, absent, leave, total, percentage: percentage(present, total) };
}

/** Per-student monthly attendance % for a whole section. */
async function sectionSummary(sectionId, month) {
  const [students, rows] = await Promise.all([
    Student.find({ sectionId, status: 'active' }).select('grNumber name').sort({ grNumber: 1 }).lean(),
    Attendance.aggregate([
      { $match: { sectionId: new mongoose.Types.ObjectId(sectionId), month } },
      { $group: { _id: { studentId: '$studentId', status: '$status' }, n: { $sum: 1 } } },
    ]),
  ]);
  const counts = new Map();
  for (const r of rows) {
    const key = String(r._id.studentId);
    counts.set(key, { ...(counts.get(key) || { P: 0, A: 0, L: 0 }), [r._id.status]: r.n });
  }
  const data = students.map((s) => {
    const c = counts.get(String(s._id)) || { P: 0, A: 0, L: 0 };
    const total = c.P + c.A + c.L;
    return { ...s, present: c.P, absent: c.A, leave: c.L, total, percentage: percentage(c.P, total) };
  });
  const classTotal = data.reduce((n, s) => n + s.total, 0);
  const classPresent = data.reduce((n, s) => n + s.present, 0);
  return { month, students: data, classPercentage: percentage(classPresent, classTotal) };
}

async function studentSummary(studentId, month) {
  const records = await Attendance.find({ studentId, month }).select('date status').sort({ date: 1 }).lean();
  return { month, ...summarise(records), records };
}

module.exports = { roster, markSection, sectionSummary, studentSummary, summarise, percentage };
