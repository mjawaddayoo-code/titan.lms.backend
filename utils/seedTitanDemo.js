/**
 * Safe, repeatable demo-data seeder for Titan Training Center LMS.
 * Adds/updates records by stable demo identifiers. It NEVER wipes collections.
 * Run: npm run seed:titan-demo
 * Development/demo use only; refuses NODE_ENV=production unless explicitly overridden.
 */
require('dotenv').config();
if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED_IN_PRODUCTION !== 'true') {
  console.error('Refusing to seed demo data in production. Set ALLOW_DEMO_SEED_IN_PRODUCTION=true only if you really intend this.');
  process.exit(1);
}
process.env.QR_SECRET ||= 'titan-local-demo-qr-secret-change-before-deployment';

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const Class = require('../models/Class');
const Course = require('../models/Course');
const Subject = require('../models/Subject');
const Assignment = require('../models/Assignment');
const Attendance = require('../models/Attendance');
const Announcement = require('../models/Announcement');
const Event = require('../models/Event');
const Admission = require('../models/AdmissionApplication');
const Result = require('../models/Result');
const { signQrToken } = require('./generateQR');

const DAYS = ['Monday', 'Wednesday', 'Friday'];
const futureDate = (daysAhead) => { const d = new Date(); d.setDate(d.getDate() + daysAhead); return d; };

async function getOrCreateUser({ email, name, password, role, links = {} }) {
  let user = await User.findOne({ email });
  if (!user) user = new User({ email, name, password, role, ...links });
  else {
    user.name = name;
    user.role = role;
    Object.assign(user, links);
    // Keep demo credentials predictable for local testing only.
    user.password = password;
    user.status = 'Active';
  }
  await user.save(); // hashes password through the model hook
  return user;
}

async function run() {
  await connectDB();
  try {
    console.log('Adding/updating Titan demo data (existing records will NOT be deleted)...');

    // Demo admin account
    const admin = await getOrCreateUser({
      email: 'admin.demo@titan.example', name: 'Titan Demo Admin', password: 'Admin@12345', role: 'admin'
    });

    // Two batches for one English course; each batch has its own schedule.
    const batchDefs = [
      { grade: 'ELC', section: 'B1', name: 'English Language - Batch 1', days: ['Monday', 'Wednesday', 'Friday'], startTime: '12:00', endTime: '14:00', durationLabel: '3 months', campus: 'Sukkur Campus', city: 'Sukkur', room: 'Room 01', capacity: 25 },
      { grade: 'ELC', section: 'B2', name: 'English Language - Batch 2', days: ['Tuesday', 'Thursday', 'Saturday'], startTime: '15:00', endTime: '17:00', durationLabel: '3 months', campus: 'Sukkur Campus', city: 'Sukkur', room: 'Room 02', capacity: 25 },
      { grade: 'WD', section: 'B1', name: 'Web Development - Batch 1', days: ['Monday', 'Tuesday', 'Thursday'], startTime: '10:00', endTime: '12:00', durationLabel: '4 months', campus: 'Karachi Campus', city: 'Karachi', room: 'Computer Lab 1', capacity: 20 },
    ];
    const batches = {};
    for (const def of batchDefs) {
      const batch = await Class.findOneAndUpdate(
        { grade: def.grade, section: def.section },
        { $set: { name: def.name, grade: def.grade, section: def.section, room: def.room, days: def.days, startTime: def.startTime, endTime: def.endTime, durationLabel: def.durationLabel, campus: def.campus, city: def.city, capacity: def.capacity, isActive: true, enrollmentOpen: true } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      );
      batches[`${def.grade}-${def.section}`] = batch;
    }

    const courseDefs = [
      { title: 'English Language', description: 'Practical English speaking, listening, reading and writing for everyday and professional communication.', durationLabel: '3 months', lessons: 36, imageUrl: '/images/classroom-training.jpg', batchKeys: ['ELC-B1', 'ELC-B2'] },
      { title: 'Web Development', description: 'Learn responsive websites, HTML, CSS, JavaScript and practical project building.', durationLabel: '4 months', lessons: 48, imageUrl: '/images/code-and-kits.jpg', batchKeys: ['WD-B1'] },
    ];
    const courses = {};
    for (const def of courseDefs) {
      const course = await Course.findOneAndUpdate(
        { title: def.title },
        { $set: { title: def.title, description: def.description, durationLabel: def.durationLabel, lessons: def.lessons, imageUrl: def.imageUrl, classes: def.batchKeys.map((key) => batches[key.replace('-', '-')]._id), isActive: true, enrollmentOpen: true } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      );
      courses[def.title] = course;
    }

    // Trainer assigned to all seeded batches.
    let teacher = await Teacher.findOne({ email: 'trainer.demo@titan.example' });
    if (!teacher) teacher = new Teacher({ teacherId: 'TCH-DEMO-01', email: 'trainer.demo@titan.example' });
    teacher.name = 'Ayesha Demo Trainer';
    teacher.phone = '+92 300 0000001';
    teacher.subject = 'English Language';
    teacher.department = 'Training';
    teacher.qualification = 'BS English';
    teacher.joined = teacher.joined || new Date('2024-01-15');
    teacher.assignedClasses = Object.values(batches).map((b) => b._id);
    teacher.status = 'Active';
    if (!teacher.qrToken) teacher.qrToken = signQrToken('teacher', teacher._id.toString());
    await teacher.save();
    const trainerUser = await getOrCreateUser({ email: 'trainer.demo@titan.example', name: teacher.name, password: 'Trainer@12345', role: 'teacher', links: { teacher: teacher._id } });

    // Subjects and assignments to populate the teacher portal.
    const englishSubject = await Subject.findOneAndUpdate(
      { code: 'TITAN-ENG-DEMO' },
      { $set: { name: 'English Language', code: 'TITAN-ENG-DEMO', teacher: teacher._id, classes: [batches['ELC-B1']._id, batches['ELC-B2']._id] } },
      { new: true, upsert: true, runValidators: true }
    );
    await Subject.findOneAndUpdate(
      { code: 'TITAN-WD-DEMO' },
      { $set: { name: 'Web Development', code: 'TITAN-WD-DEMO', teacher: teacher._id, classes: [batches['WD-B1']._id] } },
      { new: true, upsert: true, runValidators: true }
    );

    // One active demo student linked to English Batch 1.
    let student = await Student.findOne({ email: 'student.demo@titan.example' });
    if (!student) student = new Student({ studentId: '000001', email: 'student.demo@titan.example' });
    student.studentId = '000001';
    student.name = 'Muhammad Jawad Demo';
    student.class = batches['ELC-B1']._id;
    student.course = courses['English Language']._id;
    student.section = batches['ELC-B1'].section;
    student.roll = 1;
    student.phone = '+92 300 0000002';
    student.guardian = 'Demo Guardian';
    student.address = 'Sukkur, Sindh, Pakistan';
    student.gender = 'Male';
    student.admissionDate = student.admissionDate || new Date();
    student.session = String(new Date().getFullYear());
    student.fee = 5000;
    student.status = 'Active';
    if (!student.qrToken) student.qrToken = signQrToken('student', student._id.toString());
    await student.save();
    const studentUser = await getOrCreateUser({ email: 'student.demo@titan.example', name: student.name, password: 'Student@12345', role: 'student', links: { student: student._id } });

    // A second student to make class lists more realistic.
    let student2 = await Student.findOne({ email: 'student2.demo@titan.example' });
    if (!student2) student2 = new Student({ studentId: '000002', email: 'student2.demo@titan.example' });
    student2.studentId = '000002';
    Object.assign(student2, { name: 'Areeba Demo Student', class: batches['ELC-B1']._id, course: courses['English Language']._id, section: batches['ELC-B1'].section, roll: 2, phone: '+92 300 0000003', guardian: 'Demo Parent', address: 'Sukkur, Sindh, Pakistan', gender: 'Female', admissionDate: student2.admissionDate || new Date(), session: String(new Date().getFullYear()), fee: 5000, status: 'Active' });
    if (!student2.qrToken) student2.qrToken = signQrToken('student', student2._id.toString());
    await student2.save();
    await getOrCreateUser({ email: 'student2.demo@titan.example', name: student2.name, password: 'Student@12345', role: 'student', links: { student: student2._id } });

    // Useful sample assignments for the trainer/student portals.
    await Assignment.findOneAndUpdate(
      { title: 'Daily Conversation Practice - Demo', teacher: teacher._id },
      { $set: { title: 'Daily Conversation Practice - Demo', description: 'Write ten everyday English sentences and practise them aloud.', subject: englishSubject._id, classes: [batches['ELC-B1']._id], teacher: teacher._id, dueDate: futureDate(7), status: 'Open' } },
      { new: true, upsert: true, runValidators: true }
    );

    // Attendance sample, keyed by today's date so reruns update instead of duplicate.
    const today = new Date().toISOString().slice(0, 10);
    await Attendance.findOneAndUpdate(
      { type: 'student', date: today, class: batches['ELC-B1']._id },
      { $set: { type: 'student', date: today, class: batches['ELC-B1']._id, section: batches['ELC-B1'].section, takenBy: trainerUser._id, records: [
        { student: student._id, teacher: teacher._id, status: 'Present', markedBy: trainerUser._id, markedVia: 'Manual' },
        { student: student2._id, teacher: teacher._id, status: 'Present', markedBy: trainerUser._id, markedVia: 'Manual' },
      ] } },
      { new: true, upsert: true, runValidators: true }
    );

    await Announcement.findOneAndUpdate(
      { title: 'Welcome to Titan Training Center - Demo' },
      { $set: { title: 'Welcome to Titan Training Center - Demo', body: 'Welcome! Please check your selected batch schedule on the dashboard and contact the campus office if you need help.', audience: 'All', createdBy: admin._id } },
      { new: true, upsert: true, runValidators: true }
    );
    await Event.findOneAndUpdate(
      { title: 'Demo Orientation Session - Titan' },
      { $set: { title: 'Demo Orientation Session - Titan', description: 'Sample orientation event for testing the calendar and dashboard.', date: futureDate(5), startTime: '11:00', endTime: '12:00', location: 'Sukkur Campus', audience: 'All', createdBy: admin._id } },
      { new: true, upsert: true, runValidators: true }
    );

    // Approved demo applications so the admin Requests screen has records to review.
    const approvedApps = [
      { applicationNo: 'TIT-DEMO-APPROVED-001', name: 'Hamza Demo Applicant', guardian: 'Imran Demo', email: 'applicant1.demo@titan.example', phone: '+92 300 0000011', address: 'Sukkur, Sindh, Pakistan', course: courses['English Language']._id, classId: batches['ELC-B2']._id },
      { applicationNo: 'TIT-DEMO-APPROVED-002', name: 'Sana Demo Applicant', guardian: 'Nadeem Demo', email: 'applicant2.demo@titan.example', phone: '+92 300 0000012', address: 'Karachi, Sindh, Pakistan', course: courses['Web Development']._id, classId: batches['WD-B1']._id },
      { applicationNo: 'TIT-DEMO-APPROVED-003', name: 'Laiba Demo Applicant', guardian: 'Kashif Demo', email: 'applicant3.demo@titan.example', phone: '+92 300 0000013', address: 'Hyderabad, Sindh, Pakistan', course: courses['English Language']._id, classId: batches['ELC-B1']._id },
    ];
    for (const app of approvedApps) {
      await Admission.findOneAndUpdate(
        { applicationNo: app.applicationNo },
        { $set: { ...app, status: 'approved', education: 'Intermediate', reviewedBy: admin._id, reviewedAt: new Date() } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      );
    }
    // Convert the two earlier demo requests to approved as well, if they already exist.
    await Admission.updateMany(
      { applicationNo: { $in: ['TIT-DEMO-PENDING-001', 'TIT-DEMO-PENDING-002'] } },
      { $set: { status: 'approved', reviewedBy: admin._id, reviewedAt: new Date() } }
    );

    // Published demo marks for the six-digit public result lookup (000001 / 000002).
    const demoMarks = [
      { student: student._id, class: batches['ELC-B1']._id, subject: englishSubject._id, term: 'Final Term', session: String(new Date().getFullYear()), obtained: 88, total: 100, grade: 'A' },
      { student: student2._id, class: batches['ELC-B1']._id, subject: englishSubject._id, term: 'Final Term', session: String(new Date().getFullYear()), obtained: 76, total: 100, grade: 'B' },
    ];
    for (const mark of demoMarks) {
      await Result.findOneAndUpdate(
        { student: mark.student, subject: mark.subject, term: mark.term, session: mark.session },
        { $set: mark },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      );
    }

    console.log('\nTitan demo data ready. Existing records were preserved.');
    console.log('Demo logins (development only):');
    console.log('  Admin:   admin.demo@titan.example / Admin@12345');
    console.log('  Trainer: trainer.demo@titan.example / Trainer@12345');
    console.log('  Student: student.demo@titan.example / Student@12345');
    console.log('  Student: student2.demo@titan.example / Student@12345');
    console.log('Seeded: 2 courses, 3 batches, 1 trainer, 2 students (IDs 000001 and 000002), 3 approved applications, 2 published demo results, assignment, attendance, announcement and event.');
  } finally {
    await mongoose.disconnect();
  }
}

run().catch(async (err) => {
  console.error('Titan demo seed failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
