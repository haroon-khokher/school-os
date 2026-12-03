'use strict';

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const attendanceSchema = new mongoose.Schema({
  studentId: { type: ObjectId, ref: 'Student', required: true },
  sectionId: { type: ObjectId, ref: 'Section', required: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  month: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
  status: { type: String, enum: ['P', 'A', 'L'], required: true }, // Present, Absent, Leave
  markedBy: { type: ObjectId, ref: 'User' },
}, { timestamps: true });

attendanceSchema.index({ studentId: 1, date: 1 }, { unique: true });
attendanceSchema.index({ sectionId: 1, date: 1 });
attendanceSchema.index({ studentId: 1, month: 1 });

module.exports = mongoose.models.Attendance || mongoose.model('Attendance', attendanceSchema);
