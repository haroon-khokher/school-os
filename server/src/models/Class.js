'use strict';

const mongoose = require('mongoose');

const classSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  order: { type: Number, required: true },
}, { timestamps: true });

module.exports = mongoose.models.Class || mongoose.model('Class', classSchema);
