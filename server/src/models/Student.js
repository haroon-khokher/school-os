'use strict';

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const studentSchema = new mongoose.Schema({
  grNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
  name: { type: String, required: true, trim: true },
  fatherName: { type: String, trim: true, default: '' },
  classId: { type: ObjectId, ref: 'Class', required: true },
  sectionId: { type: ObjectId, ref: 'Section', required: true },
  guardianName: { type: String, trim: true, default: '' },
  guardianPhone: { type: String, trim: true, default: '' },
  // Students sharing a guardian phone number belong to one family; used for sibling discounts.
  siblingGroupId: { type: String, trim: true, index: true },
  status: { type: String, enum: ['active', 'left'], default: 'active' },
  admittedOn: { type: Date, default: Date.now },
}, { timestamps: true });

studentSchema.index({ sectionId: 1, status: 1 });
studentSchema.index({ classId: 1, status: 1 });
studentSchema.index({ name: 1 });

module.exports = mongoose.models.Student || mongoose.model('Student', studentSchema);
