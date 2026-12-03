'use strict';

const mongoose = require('mongoose');
const Student = require('../models/Student');
const Voucher = require('../models/Voucher');
const Payment = require('../models/Payment');
const Attendance = require('../models/Attendance');
const Section = require('../models/Section');
const Mark = require('../models/Mark');
const { ledgerStages, listDefaulters } = require('./ledger');
const { studentSummary, percentage } = require('./attendanceService');
const { toDay, toMonth, lastMonths } = require('../utils/dates');

const ObjectId = mongoose.Types.ObjectId;

/** Billed vs collected per voucher month, using the derived ledger. */
async function monthlyTrend(count = 12) {
  const latest = (await Voucher.findOne().sort({ month: -1 }).select('month').lean())?.month || toMonth(new Date());
  const months = lastMonths(count, latest);
  const rows = await Voucher.aggregate([
    { $match: { month: { $in: months } } },
    ...ledgerStages(),
    { $group: { _id: '$month', billed: { $sum: '$payable' }, collected: { $sum: '$paid' }, remaining: { $sum: '$remaining' } } },
  ]);
  const byMonth = new Map(rows.map((r) => [r._id, r]));
  return { latest, trend: months.map((m) => ({ month: m, billed: byMonth.get(m)?.billed || 0, collected: byMonth.get(m)?.collected || 0, remaining: byMonth.get(m)?.remaining || 0 })) };
}

async function schoolAttendanceToday() {
  const today = toDay(new Date());
  const rows = await Attendance.aggregate([{ $match: { date: today } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  const count = (s) => rows.find((r) => r._id === s)?.n || 0;
  const total = count('P') + count('A') + count('L');
  return { date: today, marked: total, present: count('P'), percentage: percentage(count('P'), total) };
}

async function adminDashboard() {
  const { latest, trend } = await monthlyTrend(12);
  const [students, statusRows, outstandingRows, defaulters, attendance, recentPayments, sectionsMarked, totalSections] = await Promise.all([
    Student.countDocuments({ status: 'active' }),
    Voucher.aggregate([{ $match: { month: latest } }, ...ledgerStages(), { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Voucher.aggregate([...ledgerStages(), { $group: { _id: '$isOverdue', remaining: { $sum: '$remaining' } } }]),
    listDefaulters({ page: 1, limit: 5 }),
    schoolAttendanceToday(),
    Payment.find().sort({ paidAt: -1 }).limit(8).populate('studentId', 'name grNumber').populate('voucherId', 'voucherNo month').lean(),
    Attendance.distinct('sectionId', { date: toDay(new Date()) }),
    Section.countDocuments(),
  ]);

  const current = trend[trend.length - 1];
  const statusCount = (s) => statusRows.find((r) => r._id === s)?.n || 0;
  const remainingWhere = (overdue) => outstandingRows.find((r) => r._id === overdue)?.remaining || 0;
  return {
    focusMonth: latest,
    kpis: {
      students,
      billed: current.billed,
      collected: current.collected,
      collectionRate: current.billed ? Math.round((current.collected / current.billed) * 1000) / 10 : 0,
      totalOutstanding: remainingWhere(true) + remainingWhere(false),
      overdueOutstanding: remainingWhere(true),
      defaulterCount: defaulters.pagination.total,
    },
    trend,
    statusBreakdown: ['paid', 'partial', 'unpaid'].map((s) => ({ status: s, count: statusCount(s) })),
    attendanceToday: { ...attendance, sectionsMarked: sectionsMarked.length, totalSections },
    topDefaulters: defaulters.data,
    recentPayments,
  };
}

async function teacherDashboard(user) {
  const sections = await Section.find({ teacherId: user.id }).populate('classId', 'name').sort({ classId: 1, name: 1 }).lean();
  const today = toDay(new Date());
  const month = toMonth(new Date());
  const cards = await Promise.all(sections.map(async (section) => {
    const [studentCount, markedToday, monthRows] = await Promise.all([
      Student.countDocuments({ sectionId: section._id, status: 'active' }),
      Attendance.countDocuments({ sectionId: section._id, date: today }),
      Attendance.aggregate([{ $match: { sectionId: section._id, month } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    const present = monthRows.find((r) => r._id === 'P')?.n || 0;
    const total = monthRows.reduce((n, r) => n + r.n, 0);
    return {
      sectionId: section._id, className: section.classId?.name, sectionName: section.name,
      students: studentCount, attendanceMarkedToday: markedToday > 0, monthAttendancePercentage: percentage(present, total),
    };
  }));
  return { month, today, sections: cards, totalStudents: cards.reduce((n, c) => n + c.students, 0) };
}

/** Parent (several children) and student (one child) share this view. */
async function familyDashboard(user) {
  const ids = user.role === 'student' ? [user.studentId].filter(Boolean) : user.studentIds;
  const month = toMonth(new Date());
  const students = await Student.find({ _id: { $in: ids } }).populate('classId', 'name').populate('sectionId', 'name').lean();

  const children = await Promise.all(students.map(async (student) => {
    const [vouchers, attendance, lastMark] = await Promise.all([
      Voucher.aggregate([{ $match: { studentId: new ObjectId(student._id) } }, ...ledgerStages(), { $sort: { month: -1 } }, { $limit: 12 }]),
      studentSummary(student._id, month),
      Mark.findOne({ studentId: student._id }).sort({ createdAt: -1 }).populate('examId', 'name term').lean(),
    ]);
    return {
      student,
      outstanding: vouchers.reduce((n, v) => n + v.remaining, 0),
      overdue: vouchers.filter((v) => v.isOverdue).length,
      vouchers: vouchers.slice(0, 6),
      attendance: { month, ...attendance, records: undefined },
      lastResult: lastMark ? { exam: lastMark.examId?.name, examId: lastMark.examId?._id, percentage: lastMark.percentage, grade: lastMark.grade, position: lastMark.position } : null,
    };
  }));
  return { children, totalOutstanding: children.reduce((n, c) => n + c.outstanding, 0) };
}

module.exports = { adminDashboard, teacherDashboard, familyDashboard };
