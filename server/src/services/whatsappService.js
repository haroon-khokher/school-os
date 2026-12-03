'use strict';

const Message = require('../models/Message');
const Student = require('../models/Student');
const { env } = require('../config/env');
const { listDefaulters } = require('./ledger');
const { formatRs } = require('./money');
const { SCHOOL_NAME } = require('../config/school');

const configured = () => env.WHATSAPP_ENABLED === 'true' && env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID;

/** Send one WhatsApp text through the Cloud API test number and log the outcome either way. */
async function send({ studentId, to, kind, body }) {
  if (!configured()) return Message.create({ studentId, to, kind, body, status: 'disabled' });
  try {
    const res = await fetch(`https://graph.facebook.com/v20.0/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: to.replace('+', ''), type: 'text', text: { body } }),
    });
    const json = await res.json();
    if (!res.ok) return Message.create({ studentId, to, kind, body, status: 'failed', error: json.error?.message || `HTTP ${res.status}` });
    return Message.create({ studentId, to, kind, body, status: 'sent', providerId: json.messages?.[0]?.id || '' });
  } catch (err) {
    return Message.create({ studentId, to, kind, body, status: 'failed', error: err.message });
  }
}

/** Fee-due reminders for every student with overdue fees (or just the given students). */
async function sendFeeReminders(studentIds = null) {
  const { data } = await listDefaulters({ studentIds, page: 1, limit: 100 });
  const logs = [];
  for (const row of data) {
    if (!row.student?.guardianPhone) continue;
    // eslint-disable-next-line no-await-in-loop
    logs.push(await send({
      studentId: row.studentId, to: row.student.guardianPhone, kind: 'fee-due',
      body: `${SCHOOL_NAME}: fee of ${formatRs(row.outstanding)} is overdue for ${row.student.name} (${row.student.grNumber}). Please pay at the school office or via JazzCash/Easypaisa.`,
    }));
  }
  return { attempted: logs.length, sent: logs.filter((l) => l.status === 'sent').length, disabled: logs.filter((l) => l.status === 'disabled').length, failed: logs.filter((l) => l.status === 'failed').length };
}

async function sendAbsenceAlerts(studentIds, date) {
  const students = await Student.find({ _id: { $in: studentIds } }).select('name guardianPhone').lean();
  for (const s of students) {
    if (!s.guardianPhone) continue;
    // eslint-disable-next-line no-await-in-loop
    await send({ studentId: s._id, to: s.guardianPhone, kind: 'absence', body: `${SCHOOL_NAME}: ${s.name} was marked absent on ${date}.` });
  }
}

module.exports = { send, sendFeeReminders, sendAbsenceAlerts };
