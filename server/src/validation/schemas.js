'use strict';

const { z } = require('zod');
const c = require('./common');
const { PAYMENT_METHODS, ROLES } = require('../config/school');

const id = z.object({ id: c.objectId });
const page = z.object(c.pagination);

module.exports = {
  id,
  login: z.object({ identifier: z.string().trim().min(2), password: z.string().min(1), rememberMe: z.boolean().optional() }),
  changePassword: z.object({ currentPassword: z.string().min(1), newPassword: c.password }),

  createUser: z.object({
    fullName: z.string().trim().min(2),
    role: z.enum(ROLES),
    username: z.string().trim().min(3).optional(),
    email: z.string().trim().email().optional(),
    phone: c.phone.optional(),
    password: c.password,
    grNumbers: z.array(z.string().trim().min(1)).optional(), // parent: children (siblings are added automatically); student: exactly one
  }).refine((u) => u.username || u.email || u.phone, { message: 'Give a username, email or phone to log in with' }),
  listUsers: page.extend({ role: z.enum(ROLES).optional(), search: z.string().trim().optional() }),
  resetPassword: z.object({ newPassword: c.password }),
  setActive: z.object({ active: z.boolean() }),

  student: z.object({
    grNumber: z.string().trim().min(1).max(20),
    name: z.string().trim().min(2),
    fatherName: z.string().trim().optional(),
    classId: c.objectId,
    sectionId: c.objectId,
    guardianName: z.string().trim().optional(),
    guardianPhone: c.phone,
  }),
  listStudents: page.extend({ classId: c.objectId.optional(), sectionId: c.objectId.optional(), search: z.string().trim().max(50).optional(), status: z.enum(['active', 'left']).optional() }),

  sectionTeacher: z.object({ teacherId: c.objectId.nullable() }),

  attendanceRoster: z.object({ sectionId: c.objectId, date: c.day }),
  attendanceMark: z.object({
    sectionId: c.objectId, date: c.day,
    records: z.array(z.object({ studentId: c.objectId, status: z.enum(['P', 'A', 'L']) })).min(1).max(200),
  }),
  attendanceSummary: z.object({ sectionId: c.objectId, month: c.month }),
  attendanceStudent: z.object({ month: c.month.optional() }),

  feeHead: z.object({ name: z.string().trim().min(2), classId: c.objectId.nullable().optional(), amount: c.rupees, active: z.boolean().optional() }),
  scholarship: z.object({
    studentId: c.objectId, label: z.string().trim().min(2),
    percent: z.number().min(0).max(100).default(0), amount: c.rupees.default(0),
    validFrom: c.month, validTo: c.month.nullable().optional(),
  }).refine((d) => d.percent > 0 || d.amount > 0, { message: 'Give a percent or a fixed amount' }),

  generateVouchers: z.object({ month: c.month, dueDate: c.day.optional(), classId: c.objectId.optional(), lateFeeAmount: c.rupees.optional() }),
  listVouchers: page.extend({
    month: c.month.optional(), status: z.enum(['paid', 'partial', 'unpaid']).optional(), overdue: z.enum(['true', 'false']).optional(),
    classId: c.objectId.optional(), studentId: c.objectId.optional(), search: z.string().trim().max(50).optional(),
  }),
  vouchersPdf: z.object({ month: c.month, classId: c.objectId.optional() }),

  payment: z.object({
    voucherId: c.objectId, amount: c.positiveRupees, method: z.enum(PAYMENT_METHODS),
    reference: z.string().trim().max(60).optional(), payerMobile: c.phone.optional(), idempotencyKey: z.string().trim().max(80).optional(),
  }),
  listPayments: page.extend({ studentId: c.objectId.optional(), method: z.enum(PAYMENT_METHODS).optional() }),

  bankRows: page.extend({ status: z.enum(['matched', 'unmatched', 'review']).optional() }),
  bankMatch: z.object({ voucherNo: z.string().trim().min(5) }),

  exam: z.object({
    name: z.string().trim().min(2), term: z.string().trim().optional(), classId: c.objectId, date: c.day.optional(),
    subjects: z.array(z.object({ name: z.string().trim().min(2), total: z.number().int().positive() })).min(1).max(15),
  }),
  marks: z.object({
    records: z.array(z.object({
      studentId: c.objectId,
      subjects: z.array(z.object({ name: z.string(), obtained: z.number().min(0) })).min(1),
    })).min(1).max(200),
  }),
  sheetQuery: z.object({ sectionId: c.objectId }),
  resultsQuery: z.object({ sectionId: c.objectId.optional() }),
  reportCardParams: z.object({ examId: c.objectId, studentId: c.objectId }),

  defaulters: page,
  reminderBody: z.object({ studentIds: z.array(c.objectId).optional() }),
};
