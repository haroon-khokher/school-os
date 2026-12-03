'use strict';

const mongoose = require('mongoose');
const { z } = require('zod');
const { DAY_RE, MONTH_RE } = require('../utils/dates');

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');
const day = z.string().regex(DAY_RE, 'Use YYYY-MM-DD');
const month = z.string().regex(MONTH_RE, 'Use YYYY-MM');
const rupees = z.number().int('Whole rupees only').nonnegative();
const positiveRupees = z.number().int('Whole rupees only').positive();

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
};

/** Pakistani mobile: 03xx-xxxxxxx, 03xxxxxxxxx, +923xxxxxxxxx or 923xxxxxxxxx. Normalised to +923xxxxxxxxx. */
const phone = z.string().trim().transform((v) => v.replace(/[\s-]/g, ''))
  .refine((v) => /^(\+92|92|0)?3\d{9}$/.test(v), 'Enter a valid Pakistani mobile number')
  .transform((v) => `+92${v.replace(/^(\+92|92|0)/, '')}`);

const password = z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Needs a letter').regex(/\d/, 'Needs a number');

module.exports = { objectId, day, month, rupees, positiveRupees, pagination, phone, password };
