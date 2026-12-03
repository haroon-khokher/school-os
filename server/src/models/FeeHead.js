'use strict';

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const feeHeadSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  // null = charged to every class; otherwise only to that class.
  classId: { type: ObjectId, ref: 'Class', default: null },
  amount: { type: Number, required: true, min: 0, validate: Number.isInteger }, // whole rupees
  active: { type: Boolean, default: true },
}, { timestamps: true });

feeHeadSchema.index({ name: 1, classId: 1 }, { unique: true });

module.exports = mongoose.models.FeeHead || mongoose.model('FeeHead', feeHeadSchema);
