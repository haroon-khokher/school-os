'use strict';

/**
 * Test world: an in-memory MongoDB replica set (so real transactions run) plus a tiny school:
 * 2 classes, 3 sections, 6 students (two siblings), one account per role.
 * NODE_ENV and JWT_SECRET are set before anything from src/ is required.
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

const request = require('supertest');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

let replSet;

async function startWorld() {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const { connectDb } = require('../../src/config/db');
  await connectDb(replSet.getUri());

  const { createApp } = require('../../src/app');
  const models = {
    User: require('../../src/models/User'), Class: require('../../src/models/Class'), Section: require('../../src/models/Section'),
    Student: require('../../src/models/Student'), FeeHead: require('../../src/models/FeeHead'),
    Voucher: require('../../src/models/Voucher'), Payment: require('../../src/models/Payment'), Discount: require('../../src/models/Discount'),
    Attendance: require('../../src/models/Attendance'), Exam: require('../../src/models/Exam'), Mark: require('../../src/models/Mark'),
    BankRow: require('../../src/models/BankRow'),
  };
  const { hashPassword } = require('../../src/services/authService');
  const passwordHash = await hashPassword('Passw0rd!');

  const [c5, c6] = await models.Class.insertMany([{ name: 'Class 5', order: 8 }, { name: 'Class 6', order: 9 }]);
  const teacherA = await models.User.create({ fullName: 'Teacher A', role: 'teacher', username: 'teachera', passwordHash });
  const teacherB = await models.User.create({ fullName: 'Teacher B', role: 'teacher', username: 'teacherb', passwordHash });
  const [s5a, s5b, s6a] = await models.Section.insertMany([
    { classId: c5._id, name: 'A', teacherId: teacherA._id }, { classId: c5._id, name: 'B', teacherId: teacherB._id }, { classId: c6._id, name: 'A', teacherId: teacherB._id },
  ]);

  const mk = (grNumber, name, cls, sec, phone) => ({ grNumber, name, classId: cls._id, sectionId: sec._id, guardianName: 'Guardian', guardianPhone: phone, siblingGroupId: `FAM-${phone.slice(-10)}` });
  const [ali, sara, omar, zoya, hamza, noor] = await models.Student.insertMany([
    mk('GR1', 'Ali Khan', c5, s5a, '+923001000001'),     // Khan family, eldest -> full price
    mk('GR2', 'Sara Khan', c6, s6a, '+923001000001'),    // Khan family, sibling -> sibling discount
    mk('GR3', 'Omar Malik', c5, s5a, '+923001000002'),
    mk('GR4', 'Zoya Raza', c5, s5b, '+923001000003'),
    mk('GR5', 'Hamza Sheikh', c5, s5b, '+923001000004'),
    mk('GR6', 'Noor Butt', c6, s6a, '+923001000005'),
  ]);

  await models.FeeHead.insertMany([
    { name: 'Tuition Fee', classId: c5._id, amount: 4000 }, { name: 'Tuition Fee', classId: c6._id, amount: 4500 },
    { name: 'Exam & Activity Fee', classId: null, amount: 1000 },
  ]);
  await models.User.create({ fullName: 'Admin', role: 'admin', username: 'admin', passwordHash });
  await models.User.create({ fullName: 'Khan Parent', role: 'parent', username: 'khanparent', passwordHash, studentIds: [ali._id, sara._id] });
  await models.User.create({ fullName: 'Malik Parent', role: 'parent', username: 'malikparent', passwordHash, studentIds: [omar._id] });
  await models.User.create({ fullName: 'Ali Khan', role: 'student', username: 'alistudent', passwordHash, studentId: ali._id });

  const app = createApp();
  return { app, request, classes: { c5, c6 }, sections: { s5a, s5b, s6a }, students: { ali, sara, omar, zoya, hamza, noor }, teachers: { teacherA, teacherB }, models };
}

/** A logged-in supertest agent (keeps the httpOnly cookie). */
async function loginAs(app, username, password = 'Passw0rd!') {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ identifier: username, password });
  if (res.status !== 200) throw new Error(`login failed for ${username}: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

async function stopWorld() {
  await require('../../src/config/db').disconnectDb();
  await replSet.stop();
}

module.exports = { startWorld, stopWorld, loginAs, request };
