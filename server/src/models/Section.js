'use strict';

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const sectionSchema = new mongoose.Schema({
  classId: { type: ObjectId, ref: 'Class', required: true },
  name: { type: String, required: true, trim: true },
  teacherId: { type: ObjectId, ref: 'User', default: null },
}, { timestamps: true });

sectionSchema.index({ classId: 1, name: 1 }, { unique: true });
sectionSchema.index({ teacherId: 1 });

module.exports = mongoose.models.Section || mongoose.model('Section', sectionSchema);
