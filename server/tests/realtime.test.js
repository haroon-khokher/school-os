'use strict';

const http = require('http');
const { io: connect } = require('socket.io-client');
const { startWorld, stopWorld, request } = require('./helpers/world');

let w; let server; let port; let sockets = [];

beforeAll(async () => {
  w = await startWorld();
  server = http.createServer(w.app);
  require('../src/services/realtime').initRealtime(server);
  await new Promise((resolve) => server.listen(0, resolve));
  port = server.address().port;
});
afterAll(async () => {
  sockets.forEach((s) => s.disconnect());
  await new Promise((resolve) => server.close(resolve));
  await stopWorld();
});

async function cookieFor(username) {
  const res = await request(w.app).post('/api/auth/login').send({ identifier: username, password: 'Passw0rd!' });
  return res.headers['set-cookie'][0].split(';')[0];
}
const open = (cookie) => new Promise((resolve, reject) => {
  const socket = connect(`http://localhost:${port}`, { extraHeaders: cookie ? { Cookie: cookie } : {}, transports: ['websocket'], reconnection: false });
  sockets.push(socket);
  socket.on('connect', () => resolve(socket));
  socket.on('connect_error', reject);
});
const next = (socket, event) => new Promise((resolve) => socket.once(event, resolve));

test('sockets without a valid login are refused', async () => {
  await expect(open(null)).rejects.toThrow('unauthorized');
});

test('a payment is announced to admins and the child\'s parent, but not to another family', async () => {
  const [adminCookie, khanCookie, malikCookie] = await Promise.all(['admin', 'khanparent', 'malikparent'].map(cookieFor));
  const [admin, khan, malik] = await Promise.all([open(adminCookie), open(khanCookie), open(malikCookie)]);
  const adminHears = next(admin, 'ledger:changed');
  const khanHears = next(khan, 'ledger:changed');
  let malikHeard = false;
  malik.on('ledger:changed', () => { malikHeard = true; });

  const { recordPayment } = require('../src/services/paymentService');
  const Voucher = require('../src/models/Voucher');
  const voucher = await Voucher.create({ voucherNo: 'VCH-209902-GR1', studentId: w.students.ali._id, month: '2099-02', dueDate: new Date('2099-02-10T23:59:59.999Z'), items: [{ name: 'Tuition Fee', amount: 4000 }], subtotal: 4000, discount: 0, lateFeeAmount: 0 });
  await recordPayment({ voucherId: voucher._id, amount: 1000, method: 'cash' });

  const payload = await adminHears;
  await khanHears;
  expect(JSON.stringify(payload)).not.toMatch(/amount|name/); // ids only: no money or names travel over the socket
  await new Promise((r) => setTimeout(r, 200));
  expect(malikHeard).toBe(false);
});
