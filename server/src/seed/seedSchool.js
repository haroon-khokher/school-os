'use strict';

const User = require('../models/User');
const Class = require('../models/Class');
const Section = require('../models/Section');
const Student = require('../models/Student');
const FeeHead = require('../models/FeeHead');
const Discount = require('../models/Discount');
const Voucher = require('../models/Voucher');
const Payment = require('../models/Payment');
const Attendance = require('../models/Attendance');
const Exam = require('../models/Exam');
const Mark = require('../models/Mark');
const BankRow = require('../models/BankRow');
const Message = require('../models/Message');
const { generateVouchers } = require('../services/voucherService');
const { saveMarks } = require('../services/resultService');
const { hashPassword } = require('../services/authService');
const { CLASS_NAMES, LATE_FEE_AMOUNT, DUE_DAY } = require('../config/school');
const { addMonths, lastMonths, toMonth, toDay, dueDateFor } = require('../utils/dates');

// Fake data only. Names are common Pakistani names; phone numbers sit in an obviously fake 0300-0xxxxxx range.
const MALE = ['Ahmed', 'Ali', 'Hassan', 'Hussain', 'Usman', 'Bilal', 'Hamza', 'Omar', 'Zain', 'Fahad', 'Imran', 'Kamran', 'Asad', 'Danish', 'Faisal', 'Junaid', 'Saad', 'Talha', 'Yasir', 'Zeeshan', 'Rayyan', 'Ayaan', 'Shahzaib', 'Haris', 'Mustafa', 'Abdullah', 'Ibrahim', 'Salman', 'Waqas', 'Arslan'];
const FEMALE = ['Ayesha', 'Fatima', 'Zainab', 'Maryam', 'Hira', 'Sana', 'Noor', 'Iqra', 'Mahnoor', 'Amna', 'Laiba', 'Rabia', 'Hafsa', 'Aiman', 'Eman', 'Zoya', 'Areeba', 'Khadija', 'Sidra', 'Anum', 'Mehwish', 'Nimra', 'Alishba', 'Dua', 'Minahil', 'Sara', 'Hoor', 'Kinza', 'Warda', 'Huma'];
const SURNAMES = ['Khan', 'Malik', 'Raza', 'Sheikh', 'Qureshi', 'Butt', 'Chaudhry', 'Mirza', 'Siddiqui', 'Ansari', 'Awan', 'Bhatti', 'Gill', 'Hashmi', 'Javed', 'Kiani', 'Lodhi', 'Mughal', 'Niazi', 'Rana', 'Saeed', 'Tariq', 'Yousaf', 'Zafar', 'Abbasi', 'Cheema', 'Dar', 'Farooqi', 'Gondal', 'Hussain'];
const TEACHER_NAMES = ['Ms. Saima Anwar', 'Mr. Tahir Mehmood', 'Ms. Rubina Kausar', 'Mr. Adnan Rafique', 'Ms. Farah Naz', 'Mr. Shoaib Akhtar', 'Ms. Uzma Bashir', 'Mr. Naveed Iqbal', 'Ms. Bushra Aslam', 'Mr. Rizwan Haider', 'Ms. Tahira Parveen', 'Mr. Khalid Mehmood', 'Ms. Shazia Noreen'];

const SUBJECTS = {
  early: [['English', 50], ['Urdu', 50], ['Maths', 50], ['Drawing', 50]],
  primary: [['English', 100], ['Urdu', 100], ['Maths', 100], ['Science', 100], ['Islamiyat', 100]],
  secondary: [['English', 100], ['Urdu', 100], ['Maths', 100], ['Science', 100], ['Islamiyat', 100], ['Computer', 100]],
};
const subjectsFor = (classIndex) => SUBJECTS[classIndex < 3 ? 'early' : classIndex < 8 ? 'primary' : 'secondary'];

/** Small deterministic random generator so every seed run produces the same school. */
function mulberry32(seed) {
  let a = seed;
  return () => {
    a += 0x6D2B79F5;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

async function wipe() {
  await Promise.all([User, Class, Section, Student, FeeHead, Discount, Voucher, Payment, Attendance, Exam, Mark, BankRow, Message].map((m) => m.deleteMany({})));
}

function buildFamilies(count, rand, classes, sections) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const students = [];
  let family = 0;
  while (students.length < count) {
    family += 1;
    const surname = pick(SURNAMES);
    const father = `${pick(MALE)} ${surname}`;
    const phone = `+92300${String(1000000 + family).slice(-7)}`;
    const roll = rand();
    const kids = roll < 0.55 ? 1 : roll < 0.88 ? 2 : 3;
    const used = new Set();
    for (let k = 0; k < kids && students.length < count; k += 1) {
      let classIndex;
      do { classIndex = Math.floor(rand() * classes.length); } while (used.has(classIndex));
      used.add(classIndex);
      const female = rand() < 0.48;
      const cls = classes[classIndex];
      const classSections = sections.filter((s) => String(s.classId) === String(cls._id));
      students.push({
        name: `${pick(female ? FEMALE : MALE)} ${surname}`, fatherName: father, guardianName: father, guardianPhone: phone,
        siblingGroupId: `FAM-${phone.slice(-10)}`, classId: cls._id, sectionId: pick(classSections)._id, classIndex, family,
      });
    }
  }
  return students;
}

/** How a student pays: most pay on time; some late, some partially, some stop paying recently. */
function paymentProfile(rand) {
  const r = rand();
  if (r < 0.68) return { kind: 'regular' };
  if (r < 0.84) return { kind: 'late' };
  if (r < 0.92) return { kind: 'partial' };
  return { kind: 'defaulter', stoppedMonthsAgo: 1 + Math.floor(rand() * 4) };
}

function paymentsForVoucher({ voucher, profile, monthsAgo, rand, now, counter }) {
  const base = voucher.subtotal - voucher.discount;
  if (base <= 0) return [];
  const method = () => ['cash', 'cash', 'bank', 'jazzcash', 'easypaisa'][Math.floor(rand() * 5)];
  const on = (dayOffset) => new Date(Math.min(voucher.dueDate.getTime() + dayOffset * 86400000, now.getTime()));
  const make = (amount, paidAt) => ({
    receiptNo: `RCP-SEED-${String(counter.n += 1).padStart(6, '0')}`, voucherId: voucher._id, studentId: voucher.studentId,
    amount, method: method(), source: 'seed', reference: '', paidAt,
  });

  if (profile.kind === 'defaulter' && monthsAgo <= profile.stoppedMonthsAgo) return [];
  if (profile.kind === 'late') return [make(base + LATE_FEE_AMOUNT, on(2 + Math.floor(rand() * 12)))];
  if (profile.kind === 'partial') {
    const first = Math.max(100, Math.floor((base * (0.4 + rand() * 0.3)) / 100) * 100);
    const list = [make(first, on(-Math.floor(rand() * 8)))];
    if (monthsAgo > 2) list.push(make(base - first + LATE_FEE_AMOUNT, on(8 + Math.floor(rand() * 10)))); // old partials get cleared late
    return list;
  }
  return [make(base, on(-Math.floor(rand() * 9)))]; // on time
}

/**
 * Seed a realistic school: Playgroup to Class 10, families with siblings, 12 months of fee history with
 * late and partial payments, recent attendance, one exam per class with marks and positions.
 */
async function seedSchool({ students: target = 800, adminPassword = 'Admin@123', log = () => {} } = {}) {
  const rand = mulberry32(2026);
  const now = new Date();
  await wipe();

  // Classes, sections, fee structure
  const classes = await Class.insertMany(CLASS_NAMES.map((name, i) => ({ name, order: i + 1 })));
  const sections = await Section.insertMany(classes.flatMap((c) => ['A', 'B'].map((name) => ({ classId: c._id, name }))));
  await FeeHead.insertMany([
    ...classes.map((c, i) => ({ name: 'Tuition Fee', classId: c._id, amount: 3500 + i * 300 })),
    { name: 'Exam & Activity Fee', classId: null, amount: 500 },
    ...classes.slice(5).map((c) => ({ name: 'Computer Fee', classId: c._id, amount: 400 })),
  ]);

  // Staff and demo accounts
  const hashes = { admin: await hashPassword(adminPassword), teacher: await hashPassword('Teacher@123'), parent: await hashPassword('Parent@123'), student: await hashPassword('Student@123') };
  await User.create({ fullName: 'Principal Admin', role: 'admin', username: 'admin', email: 'admin@school.edu', passwordHash: hashes.admin });
  const teachers = await User.insertMany(classes.map((c, i) => ({
    fullName: TEACHER_NAMES[i], role: 'teacher', username: i === 0 ? 'teacher' : `teacher${String(i + 1).padStart(2, '0')}`,
    email: i === 0 ? 'teacher@school.edu' : undefined, passwordHash: hashes.teacher,
  })));
  await Promise.all(classes.map((c, i) => Section.updateMany({ classId: c._id }, { teacherId: teachers[i]._id })));
  const sectionDocs = await Section.find().lean();

  // Students
  const raw = buildFamilies(target, rand, classes, sectionDocs);
  const grStart = 1001;
  const toInsert = raw.map((s, i) => ({ ...s, grNumber: `GR${grStart + i}` }));
  const inserted = await Student.insertMany(toInsert, { ordered: true });
  log(`students: ${inserted.length}`);

  // Parent demo accounts: the first 40 families; `parent` is the first family with 2+ children.
  const byFamily = new Map();
  inserted.forEach((s) => byFamily.set(s.siblingGroupId, [...(byFamily.get(s.siblingGroupId) || []), s]));
  const families = [...byFamily.values()];
  const demoFamily = families.find((f) => f.length >= 2) || families[0];
  const parentFamilies = [demoFamily, ...families.filter((f) => f !== demoFamily).slice(0, 39)];
  await User.insertMany(parentFamilies.map((f, i) => ({
    fullName: f[0].fatherName, role: 'parent', username: i === 0 ? 'parent' : `parent${String(i + 1).padStart(3, '0')}`,
    email: i === 0 ? 'parent@school.edu' : undefined, phone: f[0].guardianPhone, passwordHash: hashes.parent, studentIds: f.map((s) => s._id),
  })));
  const demoStudent = inserted.find((s) => s.classId.equals(classes[7]._id));
  await User.create({ fullName: demoStudent.name, role: 'student', username: 'student', email: 'student@school.edu', grNumber: demoStudent.grNumber, passwordHash: hashes.student, studentId: demoStudent._id });

  // Scholarships (4% of students)
  const scholarships = inserted.filter((_, i) => i % 25 === 0).map((s, i) => (i % 3 === 0
    ? { studentId: s._id, label: 'Staff child concession', amount: 1000, validFrom: '2000-01' }
    : { studentId: s._id, label: i % 2 ? 'Merit scholarship (50%)' : 'Merit scholarship (25%)', percent: i % 2 ? 50 : 25, validFrom: '2000-01' }));
  await Discount.insertMany(scholarships);

  // Twelve months of vouchers and payments
  const currentMonth = toMonth(now);
  const months = lastMonths(12, addMonths(currentMonth, -1));
  const profiles = new Map(inserted.map((s) => [String(s._id), paymentProfile(rand)]));
  const counter = { n: 0 };
  let voucherCount = 0;
  let paymentCount = 0;
  for (const month of months) {
    // eslint-disable-next-line no-await-in-loop
    await generateVouchers({ month, dueDate: dueDateFor(month, DUE_DAY) });
    // eslint-disable-next-line no-await-in-loop
    const vouchers = await Voucher.find({ month }).lean();
    const monthsAgo = months.length - months.indexOf(month);
    const payments = vouchers.flatMap((v) => paymentsForVoucher({ voucher: v, profile: profiles.get(String(v.studentId)), monthsAgo, rand, now, counter }));
    // eslint-disable-next-line no-await-in-loop
    if (payments.length) await Payment.insertMany(payments, { ordered: false });
    voucherCount += vouchers.length;
    paymentCount += payments.length;
  }
  log(`vouchers: ${voucherCount}, payments: ${paymentCount}`);

  // Attendance for the last 8 weeks (weekdays, up to yesterday)
  const sectionOf = new Map(inserted.map((s) => [String(s._id), s.sectionId]));
  const tendency = new Map(inserted.map((s) => [String(s._id), 0.88 + rand() * 0.11]));
  const records = [];
  for (let back = 1; back <= 56; back += 1) {
    const date = new Date(now.getTime() - back * 86400000);
    if ([0, 6].includes(date.getUTCDay())) continue;
    const day = toDay(date);
    for (const s of inserted) {
      const r = rand();
      const status = r < tendency.get(String(s._id)) ? 'P' : r < 0.97 ? 'A' : 'L';
      records.push({ studentId: s._id, sectionId: sectionOf.get(String(s._id)), date: day, month: day.slice(0, 7), status, markedBy: teachers[0]._id });
    }
  }
  for (const part of chunk(records, 5000)) {
    // eslint-disable-next-line no-await-in-loop
    await Attendance.insertMany(part, { ordered: false });
  }
  log(`attendance rows: ${records.length}`);

  // One exam per class with marks for everyone (positions are computed by the real result service)
  const examDay = toDay(new Date(now.getTime() - 40 * 86400000));
  for (let i = 0; i < classes.length; i += 1) {
    const subjects = subjectsFor(i);
    // eslint-disable-next-line no-await-in-loop
    const exam = await Exam.create({ name: 'Mid-Term Examination', term: '2026', classId: classes[i]._id, date: examDay, subjects: subjects.map(([name, total]) => ({ name, total })) });
    const classStudents = inserted.filter((s) => s.classId.equals(classes[i]._id));
    const records2 = classStudents.map((s) => {
      const ability = 0.45 + rand() * 0.5;
      return { studentId: String(s._id), subjects: subjects.map(([name, total]) => ({ name, obtained: Math.min(total, Math.round(total * Math.min(1, Math.max(0.2, ability + (rand() - 0.5) * 0.25)))) })) };
    });
    // eslint-disable-next-line no-await-in-loop
    await saveMarks({ examId: exam._id, records: records2, enteredBy: teachers[i]._id });
  }
  log('exams and marks done');

  return { classes: classes.length, sections: sections.length, students: inserted.length, vouchers: voucherCount, payments: paymentCount, attendance: records.length };
}

module.exports = { seedSchool };
