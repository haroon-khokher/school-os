'use strict';

const mongoose = require('mongoose');

let transactionsSupported = false;

function getDatabaseName(uri) {
  if (typeof uri !== 'string' || !uri) return null;
  const match = uri.match(/^mongodb(?:\+srv)?:\/\/[^/?#]+\/([^/?#]+)(?:[/?#].*)?$/i);
  return match ? decodeURIComponent(match[1]).toLowerCase() : null;
}

function normalizeDatabaseName(uri) {
  if (typeof uri !== 'string' || !uri) return uri;
  return uri.replace(/^(mongodb(?:\+srv)?:\/\/[^/?#]+\/)([^/?#]*)([/?#].*)?$/i, (_match, prefix, database, suffix = '') => {
    return `${prefix}${encodeURIComponent(decodeURIComponent(database).toLowerCase())}${suffix}`;
  });
}

async function connectDb(uri) {
  const databaseName = getDatabaseName(uri);
  uri = normalizeDatabaseName(uri);
  // runtimeAdapters: MongoDB driver 7 loads `os` with a dynamic import(), which Jest's sandbox rejects
  // ("Missing required sub-document 'driver'" on connect). Handing it the module directly works everywhere.
  await mongoose.connect(uri, {
    ...(databaseName ? { dbName: databaseName } : {}),
    runtimeAdapters: { os: require('os') },
  });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  transactionsSupported = Boolean(hello.setName) || hello.msg === 'isdbgrid';
  // Build every declared index (unique student+month voucher, unique GR number, ...) up front.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  return { transactionsSupported };
}

const disconnectDb = () => mongoose.disconnect();
const supportsTransactions = () => transactionsSupported;

// A plain standalone mongod cannot run transactions; serialise per key inside this process instead.
const chains = new Map();
async function withLocalLock(key, fn) {
  const previous = chains.get(key) || Promise.resolve();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const tail = previous.then(() => gate);
  chains.set(key, tail);
  await previous;
  try {
    return await fn(null);
  } finally {
    release();
    if (chains.get(key) === tail) chains.delete(key);
  }
}

/**
 * Run `fn(session)` atomically. Uses a MongoDB transaction (Atlas or any replica set) and
 * falls back to a per-key in-process lock on a standalone development database.
 */
async function runInTransaction(fn, lockKey = 'global') {
  if (!transactionsSupported) return withLocalLock(lockKey, fn);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await fn(session); });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = { connectDb, disconnectDb, supportsTransactions, runInTransaction, getDatabaseName, normalizeDatabaseName };
