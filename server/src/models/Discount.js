'use strict';

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

/** Scholarships. Sibling discounts are calculated automatically and need no record. */
const discountSchema = new mongoose.Schema({
  studentId: { type: ObjectId, ref: 'Student', required: true },
  label: { type: String, required: true, trim: true },
  percent: { type: Number, min: 0, max: 100, default: 0 },
  amount: { type: Number, min: 0, default: 0, validate: Number.isInteger }, // fixed Rs off; used when percent is 0
  validFrom: { type: String, required: true }, // YYYY-MM, inclusive
  validTo: { type: String, default: null },    // YYYY-MM, inclusive; null = open ended
}, { timestamps: true });

discountSchema.index({ studentId: 1 });

module.exports = mongoose.models.Discount || mongoose.model('Discount', discountSchema);
