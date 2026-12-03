'use strict';

const Section = require('../models/Section');
const Student = require('../models/Student');
const { forbidden } = require('../utils/httpError');

/**
 * Who may see which students. This is the single place roles are turned into data access,
 * so a parent who edits a URL can never reach another family's records.
 *
 *   admin   -> every student                       (returns null = no restriction)
 *   teacher -> students in sections they teach
 *   parent  -> their own children
 *   student -> themselves
 */
async function teacherSectionIds(user) {
  const sections = await Section.find({ teacherId: user.id }).select('_id').lean();
  return sections.map((s) => s._id);
}

async function allowedStudentIds(user) {
  switch (user.role) {
    case 'admin': return null;
    case 'parent': return user.studentIds;
    case 'student': return user.studentId ? [user.studentId] : [];
    case 'teacher': {
      const sectionIds = await teacherSectionIds(user);
      return Student.find({ sectionId: { $in: sectionIds } }).distinct('_id');
    }
    default: return [];
  }
}

async function assertStudentAccess(user, studentId) {
  const ids = await allowedStudentIds(user);
  if (ids && !ids.some((id) => String(id) === String(studentId))) throw forbidden('This student is not in your account');
}

async function assertSectionAccess(user, sectionId) {
  if (user.role === 'admin') return;
  const ids = await teacherSectionIds(user);
  if (user.role !== 'teacher' || !ids.some((id) => String(id) === String(sectionId))) {
    throw forbidden('This class is not assigned to you');
  }
}

module.exports = { allowedStudentIds, assertStudentAccess, assertSectionAccess, teacherSectionIds };
