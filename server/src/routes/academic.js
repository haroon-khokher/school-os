'use strict';

const express = require('express');
const Class = require('../models/Class');
const Section = require('../models/Section');
const User = require('../models/User');
const { validate } = require('../middleware/validate');
const { requireRole } = require('../middleware/authenticate');
const schemas = require('../validation/schemas');
const { notFound, badRequest } = require('../utils/httpError');

const router = express.Router();

router.get('/classes', async (req, res) => {
  res.json({ data: await Class.find().sort({ order: 1 }).lean() });
});

// Teachers only ever see the sections they teach.
router.get('/sections', async (req, res) => {
  const filter = req.user.role === 'teacher' ? { teacherId: req.user.id } : {};
  const data = await Section.find(filter).populate('classId', 'name order').populate('teacherId', 'fullName').sort({ classId: 1, name: 1 }).lean();
  res.json({ data: data.sort((a, b) => a.classId.order - b.classId.order || a.name.localeCompare(b.name)) });
});

router.patch('/sections/:id/teacher', requireRole('admin'), validate({ params: schemas.id, body: schemas.sectionTeacher }), async (req, res) => {
  const { teacherId } = req.valid.body;
  if (teacherId && !(await User.exists({ _id: teacherId, role: 'teacher' }))) throw badRequest('That user is not a teacher');
  const section = await Section.findByIdAndUpdate(req.valid.params.id, { teacherId }, { returnDocument: 'after' });
  if (!section) throw notFound('Section not found');
  res.json({ data: section });
});

module.exports = router;
