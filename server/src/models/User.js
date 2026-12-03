'use strict';

const mongoose = require('mongoose');
const { ROLES } = require('../config/school');

const { ObjectId } = mongoose.Schema.Types;

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true },
  role: { type: String, enum: ROLES, required: true },
  // Login identifiers: any one of these (plus password) signs a user in. Leave unused ones undefined.
  username: { type: String, trim: true, lowercase: true, unique: true, sparse: true },
  email: { type: String, trim: true, lowercase: true, unique: true, sparse: true },
  phone: { type: String, trim: true, unique: true, sparse: true },
  grNumber: { type: String, trim: true, unique: true, sparse: true },
  passwordHash: { type: String, required: true, select: false },
  active: { type: Boolean, default: true },
  mustChangePassword: { type: Boolean, default: false },
  failedAttempts: { type: Number, default: 0 },
  lockUntil: { type: Date, default: null },
  lastLoginAt: { type: Date, default: null },
  // Parent accounts see these children only; student accounts see studentId only.
  studentIds: [{ type: ObjectId, ref: 'Student' }],
  studentId: { type: ObjectId, ref: 'Student' },
}, { timestamps: true });

userSchema.index({ role: 1, active: 1 });

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
