'use strict';

const ExcelJS = require('exceljs');
const { startWorld, stopWorld, loginAs } = require('./helpers/world');

let w;
let admin; let teacherA; let teacherB;

beforeAll(async () => {
  w = await startWorld();
  [admin, teacherA, teacherB] = await Promise.all(['admin', 'teachera', 'teacherb'].map((u) => loginAs(w.app, u)));
});
afterAll(stopWorld);

const xlsx = async (rows) => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Students');
  rows.forEach((r) => sheet.addRow(r));
  return Buffer.from(await book.xlsx.writeBuffer());
};
const HEADER = ['GR No', 'Name', 'Father Name', 'Class', 'Section', 'Guardian Name', 'Guardian Phone'];

describe('Excel import (milestone 1)', () => {
  test('imports good rows and reports EVERY bad row with all of its reasons', async () => {
    const file = await xlsx([
      HEADER,
      ['GR100', 'Hira Qureshi', 'Tariq Qureshi', 'Class 5', 'A', 'Tariq Qureshi', '0300-1112223'],     // good
      ['GR101', 'Bilal Awan', 'Nadeem Awan', '5', 'B', 'Nadeem Awan', '+923001112224'],               // good ("5" = Class 5)
      ['GR1', 'Duplicate Of Existing', 'X', 'Class 5', 'A', 'X', '03001112225'],                      // GR exists in DB
      ['GR100', 'Same GR In File', 'X', 'Class 5', 'A', 'X', '03001112226'],                          // duplicate inside file
      ['GR102', '', 'X', 'Class 5', 'A', 'X', '03001112227'],                                         // no name
      ['GR103', 'Bad Phone', 'X', 'Class 5', 'A', 'X', '12345'],                                      // bad phone
      ['GR104', 'No Such Class', 'X', 'Class 99', 'A', 'X', '03001112228'],                           // class missing
      ['GR105', 'No Such Section', 'X', 'Class 5', 'Z', 'X', '03001112229'],                          // section missing
      ['', '', '', '', '', '', ''],                                                                    // blank row is ignored
      ['GR106', 'Many Problems', 'X', 'Class 77', 'Q', 'X', 'abc'],                                    // several problems at once
    ]);
    const res = await admin.post('/api/students/import').attach('file', file, 'students.xlsx');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ totalRows: 9, imported: 2, failedCount: 7 });

    const byRow = Object.fromEntries(res.body.failed.map((f) => [f.row, f.errors.join(' | ')]));
    expect(byRow[4]).toMatch(/already exists/);
    expect(byRow[5]).toMatch(/appears twice/);
    expect(byRow[6]).toMatch(/name/i);
    expect(byRow[7]).toMatch(/valid Pakistani mobile/);
    expect(byRow[8]).toMatch(/class "Class 99" does not exist/);
    expect(byRow[9]).toMatch(/section "Z" does not exist/);
    expect(res.body.failed.find((f) => f.row === 11).errors.length).toBeGreaterThanOrEqual(2);

    const imported = await w.models.Student.findOne({ grNumber: 'GR101' }).lean();
    expect(imported).toMatchObject({ guardianPhone: '+923001112224', siblingGroupId: 'FAM-3001112224' });
  });

  test('CSV works too, and a sheet with missing columns is refused with a clear message', async () => {
    const csv = Buffer.from('GR No,Name,Class,Section,Guardian Phone\nGR200,Csv Student,Class 6,A,03001230000\n');
    const ok = await admin.post('/api/students/import').attach('file', csv, 'students.csv');
    expect(ok.body).toMatchObject({ imported: 1, failedCount: 0 });

    const bad = await admin.post('/api/students/import').attach('file', Buffer.from('foo,bar\n1,2\n'), 'x.csv');
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/Missing columns/);
  });

  test('template download works; only admins may import', async () => {
    const tpl = await admin.get('/api/students/import-template').buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(tpl.status).toBe(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(tpl.body);
    expect(book.worksheets[0].getRow(1).getCell(1).value).toBe('GR No');
    expect((await teacherA.post('/api/students/import').attach('file', Buffer.from('a'), 'a.csv')).status).toBe(403);
  });
});

describe('attendance (milestone 2)', () => {
  const section = () => String(w.sections.s5a._id);
  const mark = (agent, date, statuses, sectionId = section()) => agent.post('/api/attendance').send({
    sectionId, date, records: Object.entries(statuses).map(([studentId, status]) => ({ studentId: String(studentId), status })),
  });

  test('a teacher marks a whole class in one request and sees it again on the roster', async () => {
    const { ali, omar } = w.students;
    const res = await mark(teacherA, '2026-03-02', { [ali._id]: 'P', [omar._id]: 'A' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ saved: 2, absent: 1 });
    const roster = await teacherA.get(`/api/attendance/roster?sectionId=${section()}&date=2026-03-02`);
    expect(roster.body.marked).toBe(true);
    expect(Object.fromEntries(roster.body.students.map((s) => [s.grNumber, s.status]))).toMatchObject({ GR1: 'P', GR3: 'A' });
  });

  test('resubmitting a day corrects it instead of duplicating', async () => {
    const { ali, omar } = w.students;
    await mark(teacherA, '2026-03-02', { [ali._id]: 'P', [omar._id]: 'L' });
    expect(await w.models.Attendance.countDocuments({ date: '2026-03-02' })).toBe(2);
    expect((await w.models.Attendance.findOne({ studentId: omar._id, date: '2026-03-02' })).status).toBe('L');
  });

  test('monthly attendance percentage per student', async () => {
    const { ali, omar } = w.students;
    await mark(teacherA, '2026-03-03', { [ali._id]: 'P', [omar._id]: 'P' });
    await mark(teacherA, '2026-03-04', { [ali._id]: 'A', [omar._id]: 'P' });
    await mark(teacherA, '2026-03-05', { [ali._id]: 'P', [omar._id]: 'A' });
    const res = await teacherA.get(`/api/attendance/summary?sectionId=${section()}&month=2026-03`);
    const byGr = Object.fromEntries(res.body.students.map((s) => [s.grNumber, s]));
    // Ali: P, P, A, P (4 days) -> 75%.  Omar: L, P, P, A (4 days) -> 50%.
    expect(byGr.GR1).toMatchObject({ present: 3, absent: 1, total: 4, percentage: 75 });
    expect(byGr.GR3).toMatchObject({ present: 2, absent: 1, leave: 1, total: 4, percentage: 50 });
    expect(res.body.classPercentage).toBe(62.5);
  });

  test('the parent portal shows the same percentage for their child', async () => {
    const parent = await loginAs(w.app, 'malikparent');
    const res = await parent.get(`/api/attendance/student/${w.students.omar._id}?month=2026-03`);
    expect(res.body).toMatchObject({ present: 2, total: 4, percentage: 50 });
  });

  test('a teacher cannot mark another teacher\'s class, future dates, or students from other sections', async () => {
    expect((await mark(teacherA, '2026-03-02', { [w.students.zoya._id]: 'P' }, String(w.sections.s5b._id))).status).toBe(403);
    expect((await mark(teacherA, '2099-01-01', { [w.students.ali._id]: 'P' })).status).toBe(400);
    expect((await mark(teacherA, '2026-03-02', { [w.students.zoya._id]: 'P' })).status).toBe(400); // Zoya is in section B
    expect((await mark(teacherB, '2026-03-02', { [w.students.ali._id]: 'P' })).status).toBe(403);
  });
});

describe('bank reconciliation (milestone 3)', () => {
  let vouchers;
  beforeAll(async () => {
    await admin.post('/api/vouchers/generate').send({ month: '2099-06', dueDate: '2099-06-10' }); // not yet due: no late fee
    vouchers = Object.fromEntries((await w.models.Voucher.find({ month: '2099-06' }).lean()).map((v) => [v.voucherNo, v]));
  });

  const statement = (rows) => Buffer.from(`Date,Reference,Narration,Amount\n${rows.map((r) => r.join(',')).join('\n')}\n`);
  const upload = (rows) => admin.post('/api/bank/upload').attach('file', statement(rows), 'statement.csv');

  test('matches payments by voucher number and lists everything else for review', async () => {
    const res = await upload([
      ['2099-06-02', 'TXN001', 'IBFT fee VCH-209906-GR1 Ali', '5000'],         // full payment -> matched
      ['2099-06-02', 'TXN002', 'IBFT VCH-209906-GR3 partial', '2000'],          // partial -> matched
      ['2099-06-03', 'TXN003', 'Cash deposit no voucher', '1500'],              // unmatched: no voucher no.
      ['2099-06-03', 'TXN004', 'VCH-209906-GR999 wrong', '1000'],               // unmatched: voucher unknown
      ['2099-06-04', 'TXN005', 'VCH-209906-GR4 too much', '99999'],             // review: exceeds balance
    ]);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ totalRows: 5, matched: 2, unmatched: 2, review: 1, duplicates: 0 });

    const ali = (await admin.get(`/api/vouchers/${vouchers['VCH-209906-GR1']._id}`)).body.data;
    const omar = (await admin.get(`/api/vouchers/${vouchers['VCH-209906-GR3']._id}`)).body.data;
    expect(ali).toMatchObject({ remaining: 0, status: 'paid' });
    expect(omar).toMatchObject({ paid: 2000, remaining: 3000, status: 'partial' });
    const payment = await w.models.Payment.findOne({ reference: 'TXN001' });
    expect(payment).toMatchObject({ method: 'bank', source: 'bank-reconciliation', amount: 5000 });
  });

  test('uploading the same statement again changes nothing', async () => {
    const again = await upload([['2099-06-02', 'TXN001', 'IBFT fee VCH-209906-GR1 Ali', '5000'], ['2099-06-02', 'TXN002', 'IBFT VCH-209906-GR3 partial', '2000']]);
    expect(again.body).toMatchObject({ matched: 0, duplicates: 2 });
    expect(await w.models.Payment.countDocuments({ source: 'bank-reconciliation' })).toBe(2);
  });

  test('unmatched and review rows are listed with reasons, and a human can resolve one', async () => {
    const list = await admin.get('/api/bank/rows?status=unmatched');
    expect(list.body.data.map((r) => r.bankRef).sort()).toEqual(['TXN003', 'TXN004']);
    expect(list.body.data.every((r) => r.reason)).toBe(true);
    expect((await admin.get('/api/bank/rows')).body.counts).toMatchObject({ matched: 2, unmatched: 2, review: 1 });

    const row = list.body.data.find((r) => r.bankRef === 'TXN003');
    const fixed = await admin.patch(`/api/bank/rows/${row._id}/match`).send({ voucherNo: 'VCH-209906-GR5' });
    expect(fixed.status).toBe(200);
    expect(fixed.body.data).toMatchObject({ status: 'matched', voucherNo: 'VCH-209906-GR5' });
    expect((await admin.get(`/api/vouchers/${vouchers['VCH-209906-GR5']._id}`)).body.data).toMatchObject({ paid: 1500, remaining: 3500 });
  });

  test('bank screens are admin only', async () => {
    expect((await teacherA.get('/api/bank/rows')).status).toBe(403);
    expect((await teacherA.post('/api/bank/upload').attach('file', Buffer.from('a'), 'a.csv')).status).toBe(403);
  });
});

describe('results (milestone 4)', () => {
  let exam;
  beforeAll(async () => {
    const res = await admin.post('/api/results/exams').send({
      name: 'Mid-Term', term: '2026', classId: String(w.classes.c5._id), date: '2026-03-10',
      subjects: [{ name: 'English', total: 100 }, { name: 'Maths', total: 100 }],
    });
    exam = res.body.data;
  });
  const entry = (student, english, maths) => ({ studentId: String(student._id), subjects: [{ name: 'English', obtained: english }, { name: 'Maths', obtained: maths }] });

  test('marks entry gives automatic totals, grades and class positions with ties', async () => {
    const { ali, omar, zoya, hamza } = w.students;
    const a = await teacherA.put(`/api/results/exams/${exam._id}/marks`).send({ records: [entry(ali, 95, 90), entry(omar, 60, 70)] });
    expect(a.status).toBe(200);
    const b = await teacherB.put(`/api/results/exams/${exam._id}/marks`).send({ records: [entry(zoya, 80, 90), entry(hamza, 95, 90)] });
    expect(b.status).toBe(200);

    const marks = Object.fromEntries((await w.models.Mark.find({ examId: exam._id }).populate('studentId', 'grNumber').lean()).map((m) => [m.studentId.grNumber, m]));
    expect(marks.GR1).toMatchObject({ obtained: 185, total: 200, percentage: 92.5, grade: 'A+', position: 1 });
    expect(marks.GR5).toMatchObject({ percentage: 92.5, position: 1 });       // tie with Ali shares first place
    expect(marks.GR4).toMatchObject({ percentage: 85, grade: 'A', position: 3 }); // next rank skips to 3
    expect(marks.GR3).toMatchObject({ percentage: 65, grade: 'C', position: 4 });
  });

  test('invalid marks are rejected (over total, missing subject, wrong class)', async () => {
    const { ali, sara } = w.students;
    expect((await admin.put(`/api/results/exams/${exam._id}/marks`).send({ records: [entry(ali, 101, 50)] })).status).toBe(400);
    expect((await admin.put(`/api/results/exams/${exam._id}/marks`).send({ records: [{ studentId: String(ali._id), subjects: [{ name: 'English', obtained: 50 }] }] })).status).toBe(400);
    expect((await admin.put(`/api/results/exams/${exam._id}/marks`).send({ records: [entry(sara, 50, 50)] })).status).toBe(400); // Sara is Class 6
  });

  test('a teacher cannot enter marks for another teacher\'s section', async () => {
    const res = await teacherA.put(`/api/results/exams/${exam._id}/marks`).send({ records: [entry(w.students.zoya, 50, 50)] });
    expect(res.status).toBe(403);
  });

  test('report card JSON and printable PDF, visible to the child\'s parent only', async () => {
    const parent = await loginAs(w.app, 'khanparent');
    const card = await parent.get(`/api/results/report-card/${exam._id}/${w.students.ali._id}`);
    expect(card.body.mark).toMatchObject({ grade: 'A+', position: 1 });
    expect(card.body.classSize).toBe(4);
    const pdf = await parent.get(`/api/results/report-card/${exam._id}/${w.students.ali._id}/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toMatch(/pdf/);
    expect((await parent.get(`/api/results/report-card/${exam._id}/${w.students.omar._id}`)).status).toBe(403);
  });
});

describe('dashboards', () => {
  test('admin dashboard figures come from the ledger', async () => {
    await admin.post('/api/vouchers/generate').send({ month: '2026-07', dueDate: '2026-07-10' });
    const first = await w.models.Voucher.findOne({ month: '2026-07' }).lean();
    await admin.post('/api/payments').send({ voucherId: String(first._id), amount: 1000, method: 'cash' });
    const res = await admin.get('/api/dashboard');
    expect(res.status).toBe(200);
    expect(res.body.kpis.students).toBe(w.models.Student && (await w.models.Student.countDocuments({ status: 'active' })));
    expect(res.body.trend).toHaveLength(12);
    expect(res.body.kpis.collected).toBeGreaterThan(0);
    const totalByStatus = res.body.statusBreakdown.reduce((n, s) => n + s.count, 0);
    expect(totalByStatus).toBe(await w.models.Voucher.countDocuments({ month: res.body.focusMonth }));
  });

  test('payments list and receipt PDF', async () => {
    const list = await admin.get('/api/payments');
    expect(list.body.data.length).toBeGreaterThan(0);
    const receipt = await admin.get(`/api/payments/${list.body.data[0]._id}/receipt`);
    expect(receipt.status).toBe(200);
    expect(receipt.headers['content-type']).toMatch(/pdf/);
  });

  test('whole-school voucher PDF run', async () => {
    const res = await admin.get('/api/vouchers/pdf?month=2026-07');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/pdf/);
    expect((await admin.get('/api/vouchers/pdf?month=2001-01')).status).toBe(404);
  });
});
