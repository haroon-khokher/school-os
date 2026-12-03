'use strict';

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const examSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  term: { type: String, trim: true, default: '' },
  classId: { type: ObjectId, ref: 'Class', required: true },
  subjects: [{ _id: false, name: { type: String, required: true }, total: { type: Number, required: true, min: 1 } }],
  date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
}, { timestamps: true });

examSchema.index({ classId: 1, name: 1 }, { unique: true });

module.exports = mongoose.models.Exam || mongoose.model('Exam', examSchema);
