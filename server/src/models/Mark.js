'use strict';

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const markSchema = new mongoose.Schema({
  examId: { type: ObjectId, ref: 'Exam', required: true },
  studentId: { type: ObjectId, ref: 'Student', required: true },
  sectionId: { type: ObjectId, ref: 'Section', required: true },
  subjects: [{ _id: false, name: String, obtained: Number, total: Number }],
  obtained: { type: Number, required: true },
  total: { type: Number, required: true },
  percentage: { type: Number, required: true },
  grade: { type: String, required: true },
  position: { type: Number, default: null }, // rank within the class for this exam; ties share a rank
  enteredBy: { type: ObjectId, ref: 'User' },
}, { timestamps: true });

markSchema.index({ examId: 1, studentId: 1 }, { unique: true });
markSchema.index({ studentId: 1 });
markSchema.index({ examId: 1, percentage: -1 });

module.exports = mongoose.models.Mark || mongoose.model('Mark', markSchema);
