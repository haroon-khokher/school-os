'use strict';

const Exam = require('../models/Exam');
const Mark = require('../models/Mark');
const Student = require('../models/Student');
const { GRADE_SCALE } = require('../config/school');
const { badRequest } = require('../utils/httpError');
const { broadcast } = require('./realtime');

const gradeFor = (percentage) => GRADE_SCALE.find((g) => percentage >= g.min).grade;

/** Totals, percentage and grade from per-subject marks. Pure. */
function scoreSubjects(subjects) {
  const obtained = subjects.reduce((n, s) => n + s.obtained, 0);
  const total = subjects.reduce((n, s) => n + s.total, 0);
  const percentage = total ? Math.round((obtained / total) * 1000) / 10 : 0;
  return { obtained, total, percentage, grade: gradeFor(percentage) };
}

/** Standard competition ranking (1, 2, 2, 4): equal percentages share a position. Pure. */
function rank(entries) {
  const sorted = [...entries].sort((a, b) => b.percentage - a.percentage || b.obtained - a.obtained);
  let position = 0;
  let previous = null;
  return sorted.map((entry, index) => {
    if (!previous || previous.percentage !== entry.percentage || previous.obtained !== entry.obtained) position = index + 1;
    previous = entry;
    return { id: entry.id, position };
  });
}

async function recomputePositions(examId) {
  const marks = await Mark.find({ examId }).select('_id percentage obtained').lean();
  const ranks = rank(marks.map((m) => ({ id: m._id, percentage: m.percentage, obtained: m.obtained })));
  if (ranks.length) await Mark.bulkWrite(ranks.map((r) => ({ updateOne: { filter: { _id: r.id }, update: { $set: { position: r.position } } } })));
}

/** Save marks for many students of one exam, then refresh class positions. */
async function saveMarks({ examId, records, enteredBy }) {
  const exam = await Exam.findById(examId).lean();
  if (!exam) throw badRequest('Exam not found');
  const subjectTotals = new Map(exam.subjects.map((s) => [s.name, s.total]));

  const students = await Student.find({ _id: { $in: records.map((r) => r.studentId) }, classId: exam.classId }).select('sectionId').lean();
  const sectionOf = new Map(students.map((s) => [String(s._id), s.sectionId]));

  const operations = records.map((record) => {
    if (!sectionOf.has(record.studentId)) throw badRequest('A student does not belong to the exam class', { studentId: record.studentId });
    const subjects = exam.subjects.map((s) => {
      const entry = record.subjects.find((x) => x.name === s.name);
      if (!entry) throw badRequest(`Missing marks for ${s.name}`, { studentId: record.studentId });
      if (entry.obtained > subjectTotals.get(s.name)) throw badRequest(`${s.name} marks cannot exceed ${s.total}`, { studentId: record.studentId });
      return { name: s.name, obtained: entry.obtained, total: s.total };
    });
    const score = scoreSubjects(subjects);
    return {
      updateOne: {
        filter: { examId, studentId: record.studentId },
        update: { $set: { sectionId: sectionOf.get(record.studentId), subjects, ...score, enteredBy } },
        upsert: true,
      },
    };
  });

  await Mark.bulkWrite(operations);
  await recomputePositions(examId);
  broadcast('results:changed', { studentIds: records.map((r) => r.studentId) });
  return { saved: records.length };
}

/** Everything the printed report card shows. */
async function reportCard(examId, studentId) {
  const [exam, student, mark] = await Promise.all([
    Exam.findById(examId).populate('classId', 'name').lean(),
    Student.findById(studentId).populate('classId', 'name').populate('sectionId', 'name').lean(),
    Mark.findOne({ examId, studentId }).lean(),
  ]);
  if (!exam || !student) throw badRequest('Exam or student not found');
  if (!mark) throw badRequest('No marks have been entered for this student yet');
  const classSize = await Mark.countDocuments({ examId });
  return { exam, student, mark, classSize };
}

module.exports = { gradeFor, scoreSubjects, rank, saveMarks, recomputePositions, reportCard };
