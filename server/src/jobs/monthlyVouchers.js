'use strict';

const cron = require('node-cron');
const { generateVouchers } = require('../services/voucherService');
const { dueDateFor, toMonth } = require('../utils/dates');
const { DUE_DAY } = require('../config/school');

/** 02:00 on the 1st of every month: bill the whole school. Safe to re-run (unique student+month index). */
function scheduleMonthlyVouchers() {
  return cron.schedule('0 2 1 * *', async () => {
    const month = toMonth(new Date());
    try {
      const result = await generateVouchers({ month, dueDate: dueDateFor(month, DUE_DAY) });
      console.log(`[cron] vouchers ${month}: created ${result.created}, already issued ${result.alreadyIssued}`);
    } catch (err) {
      console.error('[cron] voucher generation failed', err);
    }
  });
}

module.exports = { scheduleMonthlyVouchers };
