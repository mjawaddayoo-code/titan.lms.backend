/**
 * Seeds the database with demo data that mirrors src/data/mockData.js in
 * the Titan frontend, so the UI you already built lights up with real
 * records the first time you connect it to this backend.
 *
 * Usage:  npm run seed
 * Wipes and re-creates: School, Class, Subject, Teacher, Student, User,
 * Counter, Event.
 * Teacher/Student codes are generated through the same atomic counter the
 * live app uses (utils/generateID.js) - T001, T002... for teachers and
 * classNumber*100+seq (e.g. 901, 902... for Class 9) for students - so
 * seeded data and newly-registered records share one consistent sequence.
 * Leaves Assignment/Quiz/Attendance/Exam/Result/Voucher/Announcement empty -
 * create those through the app once logged in.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');

const School = require('../models/School');
const Class = require('../models/Class');
const Subject = require('../models/Subject');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const User = require('../models/User');
const Counter = require('../models/Counter');
const Event = require('../models/Event');
const { signQrToken } = require('./generateQR');
const { generateTeacherId, generateStudentId } = require('./generateID');

const CLASS_DEFS = [
  { grade: '9', section: 'A', students: 32, room: 'Room 101' },
  { grade: '9', section: 'B', students: 29, room: 'Room 102' },
  { grade: '10', section: 'A', students: 35, room: 'Room 201' },
  { grade: '10', section: 'B', students: 31, room: 'Room 202' },
  { grade: '11', section: 'A', students: 27, room: 'Room 301' },
  { grade: '11', section: 'B', students: 24, room: 'Room 302' },
  { grade: '12', section: 'A', students: 22, room: 'Room 401' },
  { grade: '12', section: 'B', students: 20, room: 'Room 402' },
];

const TEACHER_DEFS = [
  { name: 'Ahmed Khan', email: 'ahmed.khan@titan.edu', subject: 'English', department: 'Languages', classGrades: ['9-A', '10-A'] },
  { name: 'Sara Malik', email: 'sara.malik@titan.edu', subject: 'Mathematics', department: 'Mathematics', classGrades: ['9-A', '9-B', '12-A'] },
  { name: 'Bilal Hussain', email: 'bilal.hussain@titan.edu', subject: 'Physics', department: 'Science', classGrades: ['10-B', '11-B'] },
  { name: 'Ayesha Raza', email: 'ayesha.raza@titan.edu', subject: 'Chemistry', department: 'Science', classGrades: ['11-A', '12-B'] },
  { name: 'Hina Tariq', email: 'hina.tariq@titan.edu', subject: 'Biology', department: 'Science', classGrades: ['11-A'] },
];

const SUBJECT_DEFS = [
  { name: 'English', code: 'ENG101', teacherEmail: 'ahmed.khan@titan.edu', classGrades: ['9-A', '10-A'] },
  { name: 'Mathematics', code: 'MATH101', teacherEmail: 'sara.malik@titan.edu', classGrades: ['9-A', '9-B', '12-A'] },
  { name: 'Physics', code: 'PHY101', teacherEmail: 'bilal.hussain@titan.edu', classGrades: ['10-B', '11-B'] },
  { name: 'Chemistry', code: 'CHEM101', teacherEmail: 'ayesha.raza@titan.edu', classGrades: ['11-A', '12-B'] },
  { name: 'Computer Science', code: 'CS101', teacherEmail: 'ahmed.khan@titan.edu', classGrades: ['10-A', '11-A'] },
  { name: 'Biology', code: 'BIO101', teacherEmail: 'hina.tariq@titan.edu', classGrades: ['11-A', '12-B'] },
];

const FIRST_NAMES = ['Muhammad', 'Ali', 'Hassan', 'Zainab', 'Fatima', 'Ayaan', 'Hamza', 'Sana', 'Areeba', 'Bilal', 'Usman', 'Mahnoor', 'Rida', 'Omar', 'Laiba', 'Talha'];
const LAST_NAMES = ['Jawad', 'Khan', 'Raza', 'Malik', 'Ahmed', 'Iqbal', 'Farooq', 'Butt', 'Sheikh', 'Chaudhry'];

const run = async () => {
  await connectDB();
  console.log('Connected. Wiping existing demo collections...');

  await Promise.all([
    School.deleteMany({}),
    Class.deleteMany({}),
    Subject.deleteMany({}),
    Teacher.deleteMany({}),
    Student.deleteMany({}),
    User.deleteMany({}),
    Counter.deleteMany({}), // reset code sequences (T001.../101...) so they match the freshly wiped data
    Event.deleteMany({}),
  ]);

  // 1. School branding
  await School.create({
    schoolName: 'Titan',
    schoolAddress: '221 Learning Avenue, Metro City',
    schoolPhone: '+1 (555) 010-2030',
    schoolEmail: 'info@titan.edu',
    schoolWebsite: 'https://titan.edu',
    schoolMotto: 'Modern Learning. Smarter School Management.',
    academicSession: '2026-2027',
  });
  console.log('School branding created.');

  // 2. Classes
  const classDocs = {};
  for (const def of CLASS_DEFS) {
    const doc = await Class.create({
      name: `${def.grade}-${def.section}`,
      grade: def.grade,
      section: def.section,
      room: def.room,
    });
    classDocs[`${def.grade}-${def.section}`] = doc;
  }
  console.log(`${CLASS_DEFS.length} classes created.`);

  // 3. Teachers + linked User accounts
  const teacherDocs = {};
  for (const def of TEACHER_DEFS) {
    const assignedClasses = def.classGrades.map((g) => classDocs[g]._id);
    const teacherId = await generateTeacherId(); // e.g. T001, T002... (atomic, sequential)
    const teacher = await Teacher.create({
      teacherId,
      name: def.name,
      email: def.email,
      phone: '+1 (555) 000-0000',
      subject: def.subject,
      department: def.department,
      joined: new Date('2020-01-01'),
      assignedClasses,
      status: 'Active',
    });
    teacher.qrToken = signQrToken('teacher', teacher._id.toString());
    await teacher.save();
    teacherDocs[def.email] = teacher;

    await User.create({
      name: def.name,
      email: def.email,
      password: 'Teacher@123',
      role: 'teacher',
      teacher: teacher._id,
    });

    // Set the class teacher on the first class they're assigned to.
    const firstClass = classDocs[def.classGrades[0]];
    if (firstClass && !firstClass.classTeacher) {
      firstClass.classTeacher = teacher._id;
      await firstClass.save();
    }
  }
  console.log(`${TEACHER_DEFS.length} teachers created (password: Teacher@123).`);

  // 4. Subjects
  for (const def of SUBJECT_DEFS) {
    await Subject.create({
      name: def.name,
      code: def.code,
      teacher: teacherDocs[def.teacherEmail]?._id,
      classes: def.classGrades.map((g) => classDocs[g]._id),
    });
  }
  console.log(`${SUBJECT_DEFS.length} subjects created.`);

  // 5. Students
  let studentCounter = 0;
  let firstStudentEmail = null;

  for (const def of CLASS_DEFS) {
    const classDoc = classDocs[`${def.grade}-${def.section}`];
    for (let i = 0; i < def.students; i += 1) {
      const roll = i + 1;
      const fn = FIRST_NAMES[studentCounter % FIRST_NAMES.length];
      const ln = LAST_NAMES[(studentCounter * 3) % LAST_NAMES.length];
      // Class-based sequential code, e.g. 901, 902... for Class 9 (atomic, per-class counter)
      const studentId = await generateStudentId(classDoc);
      const email = `${fn.toLowerCase()}.${ln.toLowerCase()}${roll}@student.titan.edu`;

      const student = await Student.create({
        studentId,
        name: `${fn} ${ln}`,
        class: classDoc._id,
        section: def.section,
        roll,
        email,
        phone: '+1 (555) 000-0000',
        guardian: `${LAST_NAMES[(studentCounter + 2) % LAST_NAMES.length]} Family`,
        dob: new Date(`20${8 + (studentCounter % 5)}-0${1 + (i % 9)}-1${i % 9}`),
        gender: studentCounter % 2 === 0 ? 'Male' : 'Female',
        admissionDate: new Date('2025-08-01'),
        session: '2026-2027',
        status: studentCounter % 11 === 0 ? 'Inactive' : 'Active',
        // Central fee amount, grade-scaled - demonstrates the fee system
        // with real (if illustrative) data instead of leaving it at 0.
        fee: 4000 + Number(def.grade) * 200,
      });
      student.qrToken = signQrToken('student', student._id.toString());
      await student.save();

      await User.create({
        name: student.name,
        email,
        password: 'Student@123',
        role: 'student',
        student: student._id,
      });

      if (!firstStudentEmail) firstStudentEmail = email;
      studentCounter += 1;
    }
  }
  console.log(`${studentCounter} students created (password: Student@123).`);

  // 5b. Demo receptionist account.
  await User.create({
    name: 'Front Desk',
    email: 'reception@titan.edu',
    password: 'Reception@123',
    role: 'receptionist',
  });
  console.log('Receptionist account created (password: Reception@123).');

  // 5d. Demo events to exercise the Events feature immediately - created
  // just below, once the admin User (the required createdBy) exists.

  // 6. Admin account
  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@titan.edu';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'ChangeMe123!';
  const admin = await User.create({
    name: 'Imran Sheikh',
    email: adminEmail,
    password: adminPassword,
    role: 'admin',
  });
  console.log(`Admin account created: ${adminEmail} / ${adminPassword}`);

  // 7. A couple of demo events (one for everyone, one class-specific) so
  // the Events feature has real data to show immediately.
  const inTwoWeeks = new Date();
  inTwoWeeks.setDate(inTwoWeeks.getDate() + 14);
  const nextMonth = new Date();
  nextMonth.setDate(nextMonth.getDate() + 30);

  await Event.create({
    title: 'Annual Sports Day',
    description: 'A full day of inter-class sports competitions and awards.',
    date: inTwoWeeks,
    startTime: '09:00',
    endTime: '15:00',
    location: 'Main Sports Ground',
    audience: 'All',
    createdBy: admin._id,
  });
  await Event.create({
    title: 'Teacher Meeting - Grade 9',
    description: 'Discuss term progress with subject teachers.',
    date: nextMonth,
    startTime: '10:00',
    endTime: '13:00',
    location: 'Room 101-102',
    audience: 'Class',
    classes: [classDocs['9-A']._id, classDocs['9-B']._id],
    createdBy: admin._id,
  });
  console.log('2 demo events created.');

  console.log('\nSeed complete. Sample logins:');
  console.log(`  Admin:       ${adminEmail} / ${adminPassword}`);
  console.log(`  Teacher:     ${TEACHER_DEFS[0].email} / Teacher@123`);
  console.log(`  Student:     ${firstStudentEmail} / Student@123`);
  console.log('  Receptionist: reception@titan.edu / Reception@123');

  await mongoose.disconnect();
  process.exit(0);
};

run().catch((err) => {
  console.error('Seeding failed:', err);
  process.exit(1);
});
