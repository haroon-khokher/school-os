'use strict';

const crypto = require('crypto');
const { badRequest } = require('../utils/httpError');

/**
 * Sandbox adapter for JazzCash / Easypaisa. It mimics a wallet API without any real money moving:
 * a payer mobile number ending in 0000 is declined, every other number succeeds.
 * Replace the body of charge() / refund() with the real provider SDK calls when going live.
 */
const PREFIX = { jazzcash: 'JC', easypaisa: 'EP' };

async function charge({ method, amount, payerMobile, voucherNo }) {
  if (!PREFIX[method]) throw badRequest(`${method} is not a wallet method`);
  if (!payerMobile) throw badRequest('Wallet payments need the payer mobile number');
  if (payerMobile.endsWith('0000')) throw badRequest('Wallet payment declined by provider (sandbox)');
  return { providerRef: `${PREFIX[method]}-SBX-${crypto.randomBytes(5).toString('hex').toUpperCase()}`, amount, voucherNo };
}

async function refund({ providerRef }) {
  return { providerRef, refunded: true };
}

module.exports = { charge, refund };
