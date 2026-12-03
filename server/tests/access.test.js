'use strict';

const { startWorld, stopWorld, loginAs, request } = require('./helpers/world');

let w;
let admin; let khanParent; let malikParent; let student; let teacherA; let teacherB;
let aliVoucher; let omarVoucher;

beforeAll(async () => {
  w = await startWorld();
  admin = await loginAs(w.app, 'admin');
  await admin.post('/api/vouchers/generate').send({ month: '2026-01', dueDate: '2026-01-10' });
  aliVoucher = await w.models.Voucher.findOne({ studentId: w.students.ali._id }).lean();
  omarVoucher = await w.models.Voucher.findOne({ studentId: w.students.omar._id }).lean();
  [khanParent, malikParent, student, teacherA, teacherB] = await Promise.all(['khanparent', 'malikparent', 'alistudent', 'teachera', 'teacherb'].map((u) => loginAs(w.app, u)));
});
afterAll(stopWorld);

describe('authentication', () => {
  test('requests without a login are rejected', async () => {
    for (const path of ['/api/students', '/api/vouchers', '/api/dashboard', '/api/payments']) {
      expect((await request(w.app).get(path)).status).toBe(401);
    }
  });

  test('login sets an httpOnly cookie and /me returns the user', async () => {
    const res = await request(w.app).post('/api/auth/login').send({ identifier: 'admin', password: 'Passw0rd!' });
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie'][0]).toMatch(/token=.*HttpOnly/i);
    expect(res.body.user).toMatchObject({ role: 'admin' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);
  });

  test('students can sign in with their GR number, wrong passwords are rejected with the same message', async () => {
    await w.models.User.updateOne({ username: 'alistudent' }, { grNumber: 'GR1' });
    expect((await request(w.app).post('/api/auth/login').send({ identifier: 'gr1', password: 'Passw0rd!' })).status).toBe(200);
    const wrongUser = await request(w.app).post('/api/auth/login').send({ identifier: 'nobody', password: 'x' });
    const wrongPass = await request(w.app).post('/api/auth/login').send({ identifier: 'admin', password: 'wrong' });
    expect([wrongUser.status, wrongPass.status]).toEqual([401, 401]);
    expect(wrongUser.body.error.message).toBe(wrongPass.body.error.message);
  });

  test('five wrong passwords lock the account', async () => {
    for (let i = 0; i < 5; i += 1) await request(w.app).post('/api/auth/login').send({ identifier: 'malikparent', password: 'bad' });
    const locked = await request(w.app).post('/api/auth/login').send({ identifier: 'malikparent', password: 'Passw0rd!' });
    expect(locked.status).toBe(423);
    await w.models.User.updateOne({ username: 'malikparent' }, { lockUntil: null });
  });

  test('a disabled account loses access immediately', async () => {
    const temp = await loginAs(w.app, 'teacherb');
    await w.models.User.updateOne({ username: 'teacherb' }, { active: false });
    expect((await temp.get('/api/dashboard')).status).toBe(401);
    await w.models.User.updateOne({ username: 'teacherb' }, { active: true });
  });

  test('users can change their password', async () => {
    const agent = await loginAs(w.app, 'khanparent');
    expect((await agent.post('/api/auth/change-password').send({ currentPassword: 'wrong', newPassword: 'Newpass123' })).status).toBe(401);
    expect((await agent.post('/api/auth/change-password').send({ currentPassword: 'Passw0rd!', newPassword: 'weak' })).status).toBe(400);
    expect((await agent.post('/api/auth/change-password').send({ currentPassword: 'Passw0rd!', newPassword: 'Newpass123' })).status).toBe(200);
    expect((await request(w.app).post('/api/auth/login').send({ identifier: 'khanparent', password: 'Newpass123' })).status).toBe(200);
    await w.models.User.updateOne({ username: 'khanparent' }, { passwordHash: (await w.models.User.findOne({ username: 'admin' }).select('+passwordHash')).passwordHash });
  });
});

describe('a parent sees only their own children', () => {
  test('student list is limited to the family', async () => {
    const res = await khanParent.get('/api/students');
    expect(res.body.data.map((s) => s.grNumber).sort()).toEqual(['GR1', 'GR2']);
  });

  test('editing the URL to another family\'s student, voucher, attendance or results returns 403', async () => {
    const omar = w.students.omar._id;
    expect((await khanParent.get(`/api/students/${omar}`)).status).toBe(403);
    expect((await khanParent.get(`/api/vouchers/${omarVoucher._id}`)).status).toBe(403);
    expect((await khanParent.get(`/api/vouchers/${omarVoucher._id}/pdf`)).status).toBe(403);
    expect((await khanParent.get(`/api/attendance/student/${omar}`)).status).toBe(403);
    expect((await khanParent.get(`/api/results/student/${omar}`)).status).toBe(403);
    expect((await khanParent.get(`/api/payments?studentId=${omar}`)).status).toBe(403);
  });

  test('vouchers list only contains their children, even when asking for everything', async () => {
    const res = await khanParent.get('/api/vouchers?limit=100');
    expect(res.body.data.every((v) => ['GR1', 'GR2'].includes(v.studentId.grNumber))).toBe(true);
    expect(res.body.pagination.total).toBe(2);
    const spoof = await khanParent.get(`/api/vouchers?studentId=${w.students.omar._id}`);
    expect(spoof.body.data).toHaveLength(0);
  });

  test('they can open their own child\'s voucher PDF', async () => {
    const res = await khanParent.get(`/api/vouchers/${aliVoucher._id}/pdf`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/pdf/);
  });

  test('admin-only routes are closed to parents', async () => {
    for (const [method, path] of [['get', '/api/users'], ['get', '/api/vouchers/defaulters'], ['get', '/api/bank/rows'], ['get', '/api/fees/fee-heads'], ['get', '/api/messages']]) {
      expect((await khanParent[method](path)).status).toBe(403);
    }
    expect((await khanParent.post('/api/students').send({})).status).toBe(403);
  });

  test('their dashboard contains only their family', async () => {
    const res = await khanParent.get('/api/dashboard');
    expect(res.body.role).toBe('parent');
    expect(res.body.children.map((c) => c.student.grNumber).sort()).toEqual(['GR1', 'GR2']);
    expect(res.body.totalOutstanding).toBeGreaterThan(0);
  });
});

describe('a student sees only themselves', () => {
  test('own record yes, a sibling or classmate no', async () => {
    expect((await student.get(`/api/students/${w.students.ali._id}`)).status).toBe(200);
    expect((await student.get(`/api/students/${w.students.sara._id}`)).status).toBe(403);
    expect((await student.get(`/api/students/${w.students.omar._id}`)).status).toBe(403);
    expect((await student.get('/api/students')).body.data).toHaveLength(1);
  });

  test('cannot pay or mark attendance', async () => {
    expect((await student.post('/api/payments').send({ voucherId: String(aliVoucher._id), amount: 100, method: 'cash' })).status).toBe(403);
    expect((await student.post('/api/attendance').send({ sectionId: String(w.sections.s5a._id), date: '2026-01-05', records: [{ studentId: String(w.students.ali._id), status: 'P' }] })).status).toBe(403);
  });
});

describe('a teacher sees only their own classes', () => {
  test('student list and sections are limited to their sections', async () => {
    expect((await teacherA.get('/api/students')).body.data.map((s) => s.grNumber).sort()).toEqual(['GR1', 'GR3']);
    expect((await teacherA.get('/api/sections')).body.data).toHaveLength(1);
    expect((await teacherB.get('/api/students')).body.data.map((s) => s.grNumber).sort()).toEqual(['GR2', 'GR4', 'GR5', 'GR6']);
  });

  test('cannot read another class\'s student, roster or summary', async () => {
    expect((await teacherA.get(`/api/students/${w.students.zoya._id}`)).status).toBe(403);
    expect((await teacherA.get(`/api/attendance/roster?sectionId=${w.sections.s5b._id}&date=2026-01-05`)).status).toBe(403);
    expect((await teacherA.get(`/api/attendance/summary?sectionId=${w.sections.s5b._id}&month=2026-01`)).status).toBe(403);
  });

  test('has no access to fees, vouchers or payments', async () => {
    for (const path of ['/api/vouchers', '/api/vouchers/defaulters', '/api/payments', '/api/users']) {
      expect((await teacherA.get(path)).status).toBe(403);
    }
  });

  test('dashboard lists only their sections', async () => {
    const res = await teacherA.get('/api/dashboard');
    expect(res.body.sections).toHaveLength(1);
    expect(res.body.sections[0]).toMatchObject({ className: 'Class 5', sectionName: 'A', students: 2 });
  });
});

describe('admin account provisioning', () => {
  test('creating a parent links the named child and all siblings; validation errors are reported', async () => {
    const res = await admin.post('/api/users').send({ fullName: 'New Parent', role: 'parent', username: 'newparent', password: 'Secret123', grNumbers: ['GR1'] });
    expect(res.status).toBe(201);
    expect(res.body.data.studentIds).toHaveLength(2); // Ali + his sibling Sara
    expect((await admin.post('/api/users').send({ fullName: 'Dup', role: 'parent', username: 'newparent', password: 'Secret123', grNumbers: ['GR1'] })).status).toBe(409);
    expect((await admin.post('/api/users').send({ fullName: 'Bad', role: 'parent', username: 'badparent', password: 'Secret123', grNumbers: ['GR999'] })).status).toBe(400);
    expect((await admin.post('/api/users').send({ fullName: 'Weak', role: 'teacher', username: 'weak', password: 'short' })).status).toBe(400);
  });

  test('admin cannot disable their own account', async () => {
    const me = await w.models.User.findOne({ username: 'admin' });
    expect((await admin.patch(`/api/users/${me._id}/active`).send({ active: false })).status).toBe(400);
  });
});

describe('request safety', () => {
  test('state-changing requests from an unknown website origin are refused', async () => {
    const res = await admin.post('/api/vouchers/generate').set('Origin', 'https://evil.example').send({ month: '2026-05' });
    expect(res.status).toBe(403);
  });

  test('malformed ids and JSON return 400, not 500', async () => {
    expect((await admin.get('/api/vouchers/not-an-id')).status).toBe(400);
    const res = await admin.post('/api/payments').set('Content-Type', 'application/json').send('{bad json');
    expect(res.status).toBe(400);
  });
});
