'use strict';

const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

/** Log of every WhatsApp message the system attempts to send (stretch goal). */
const messageSchema = new mongoose.Schema({
  studentId: { type: ObjectId, ref: 'Student' },
  to: { type: String, required: true },
  kind: { type: String, enum: ['fee-due', 'absence'], required: true },
  body: { type: String, required: true },
  status: { type: String, enum: ['sent', 'failed', 'disabled'], required: true },
  providerId: { type: String, default: '' },
  error: { type: String, default: '' },
}, { timestamps: true });

messageSchema.index({ createdAt: -1 });

module.exports = mongoose.models.Message || mongoose.model('Message', messageSchema);
