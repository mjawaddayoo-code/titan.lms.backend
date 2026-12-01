const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const Admission = require('../models/AdmissionApplication');
const Course = require('../models/Course');
const Class = require('../models/Class');
const Student = require('../models/Student');
const User = require('../models/User');
const Counter = require('../models/Counter');
const { generateStudentId, generateRollNumber } = require('../utils/generateID');
const { signQrToken } = require('../utils/generateQR');
const { sendAccountCreatedEmail } = require('../utils/email');

// Finds the open batch of a course that still has room. Batches are an
// internal/center concern: applicants never see or choose them. When several
// batches are open, the one with the most free seats is used (unlimited
// capacity batches rank first).
async function pickAvailableBatch(course) {
  const populated = course.populated && course.populated('classes') ? course : await Course.findById(course._id).populate('classes');
  let best = null;
  for (const batch of (populated.classes || [])) {
    if (!batch || batch.isActive === false || batch.enrollmentOpen === false) continue;
    const enrolled = await Student.countDocuments({ class: batch._id, status: 'Active' });
    if (batch.capacity > 0 && enrolled >= batch.capacity) continue;
    const free = batch.capacity > 0 ? batch.capacity - enrolled : Number.MAX_SAFE_INTEGER;
    if (!best || free > best.free) best = { batch, free };
  }
  return best ? best.batch : null;
}

// Public endpoint: courses only. No batch, room, schedule or seat data is
// exposed - that information is for the center team (admin/reception).
const publicCourses = asyncHandler(async (_req, res) => {
  const courses = await Course.find({ isActive: { $ne: false }, enrollmentOpen: { $ne: false } }).populate('classes').sort({ title: 1 });
  const items = [];
  for (const course of courses) {
    const batch = await pickAvailableBatch(course);
    if (!batch) continue;
    items.push({ _id: course._id, title: course.title, description: course.description || '', imageUrl: course.imageUrl || '', duration: course.durationLabel || (course.lessons ? `${course.lessons} lessons` : 'Duration announced by center') });
  }
  res.json({ success: true, items });
});

const submitApplication = asyncHandler(async (req, res) => {
  const { name, guardian, email, phone, whatsapp, cnic, address, dob, gender, education, courseId } = req.body;
  if (!name || !guardian || !email || !phone || !address || !courseId) {
    res.status(400); throw new Error('Please complete all required fields and select a course.');
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  const course = await Course.findById(courseId);
  if (!course || course.isActive === false || course.enrollmentOpen === false) {
    res.status(400); throw new Error('Please select a valid course.');
  }
  // Make sure at least one batch can take a student; the actual batch is
  // assigned automatically when the application is approved.
  const openBatch = await pickAvailableBatch(course);
  if (!openBatch) { res.status(409); throw new Error('This course has no open seats right now. Please choose another course or contact the center.'); }
  const existing = await Admission.findOne({ email: normalizedEmail, course: courseId, status: { $in: ['pending', 'processing'] } });
  if (existing) { res.status(409); throw new Error('You already have a pending application for this course.'); }
  const counter = await Counter.findOneAndUpdate({ key: 'publicAdmission' }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  const application = await Admission.create({
    name: String(name).trim(), guardian: String(guardian).trim(), email: normalizedEmail, phone: String(phone).trim(),
    whatsapp: whatsapp ? String(whatsapp).trim() : undefined, cnic: cnic ? String(cnic).trim() : undefined,
    address: String(address).trim(), dob: dob || undefined, gender: gender || undefined, education, course: courseId,
    applicationNo: `TIT-APP-${new Date().getFullYear()}-${String(counter.seq).padStart(5, '0')}`,
    entryTestRollNumber: String(counter.seq).padStart(6, '0')
  });
  res.status(201).json({ success: true, message: 'Application submitted successfully. It will be reviewed by the center team.', applicationNo: application.applicationNo, rollNumber: application.entryTestRollNumber });
});

const listApplications = asyncHandler(async (req, res) => {
  const filter = req.query.status ? { status: req.query.status } : {};
  const items = await Admission.find(filter).populate('course', 'title').populate('classId', 'name grade section').sort({ createdAt: -1 });
  res.json({ success: true, items });
});

const reviewApplication = asyncHandler(async (req, res) => {
  if (!['approve', 'reject'].includes(req.body.action)) {
    res.status(400); throw new Error('Choose approve or reject.');
  }

  if (req.body.action === 'reject') {
    const rejected = await Admission.findOneAndUpdate(
      { _id: req.params.id, status: 'pending' },
      { $set: { status: 'rejected', rejectionReason: String(req.body.reason || '').trim(), reviewedBy: req.user._id, reviewedAt: new Date() } },
      { new: true }
    );
    if (!rejected) {
      const exists = await Admission.exists({ _id: req.params.id });
      if (!exists) { res.status(404); throw new Error('Application not found.'); }
      res.status(409); throw new Error('This application has already been reviewed or is being processed.');
    }
    return res.json({ success: true, message: 'Application rejected.', item: rejected });
  }

  // Atomic claim prevents two Admin/Reception users approving the same
  // application simultaneously and generating duplicate accounts/rolls.
  const app = await Admission.findOneAndUpdate(
    { _id: req.params.id, status: 'pending' },
    { $set: { status: 'processing' } },
    { new: true }
  );
  if (!app) {
    const exists = await Admission.exists({ _id: req.params.id });
    if (!exists) { res.status(404); throw new Error('Application not found.'); }
    res.status(409); throw new Error('This application has already been reviewed or is being processed.');
  }

  let student = null;
  let createdUser = null;
  try {
    const course = await Course.findById(app.course).populate('classes');
    if (!course) { res.status(400); throw new Error('The selected course no longer exists. Please update the application before approving.'); }
    // Auto-assign: use the batch stored on older applications if it is still
    // valid, otherwise pick the open batch of the course with the most free seats.
    let batch = app.classId ? await Class.findById(app.classId) : null;
    if (!batch || batch.isActive === false) batch = await pickAvailableBatch(course);
    if (!batch) { res.status(409); throw new Error('This course has no open batch with free seats. Open a batch or increase capacity, then approve again.'); }
    app.classId = batch._id;
    const existingUser = await User.findOne({ email: app.email });
    if (existingUser) { res.status(409); throw new Error('An account already uses this email. Resolve the duplicate before approving.'); }

    const studentId = await generateStudentId(batch);
    const roll = await generateRollNumber(batch._id);
    student = await Student.create({
      studentId, name: app.name, class: batch._id, course: app.course, section: batch.section, roll,
      email: app.email, phone: app.phone, guardian: app.guardian, address: app.address,
      dob: app.dob, gender: app.gender, admissionDate: new Date(), session: String(new Date().getFullYear()),
      fee: 1000, status: 'Active'
    });
    student.qrToken = signQrToken('student', student._id.toString());
    await student.save();

    const temporaryPassword = crypto.randomBytes(12).toString('base64url') + 'A7!';
    createdUser = await User.create({ name: app.name, email: app.email, password: temporaryPassword, role: 'student', student: student._id, mustChangePassword: true });

    app.status = 'approved'; app.student = student._id; app.reviewedBy = req.user._id; app.reviewedAt = new Date();
    await app.save();
    const emailSent = await sendAccountCreatedEmail({ name: app.name, email: app.email, password: temporaryPassword, roleLabel: 'Student', courseDetails: { entryTestRollNumber: app.entryTestRollNumber || '', rollNumber: String(student.roll), cnic: app.cnic || '', course: course.title, batch: batch.name, days: (batch.days || []).join(', '), time: batch.startTime && batch.endTime ? `${batch.startTime} - ${batch.endTime}` : '', duration: batch.durationLabel || course.durationLabel || '', location: [batch.campus, batch.city].filter(Boolean).join(', ') } });
    return res.json({ success: true, message: emailSent ? 'Application approved and login details emailed.' : 'Application approved, but email could not be sent. Configure SMTP and use the secure password reset workflow.', emailSent, item: app });
  } catch (error) {
    // Roll back partially-created records when account creation fails, then
    // return the application to pending so an authorized staff member can retry.
    if (createdUser) await User.findByIdAndDelete(createdUser._id).catch(() => {});
    if (student) await Student.findByIdAndDelete(student._id).catch(() => {});
    await Admission.updateOne({ _id: app._id, status: 'processing' }, { $set: { status: 'pending' } }).catch(() => {});
    throw error;
  }
});

const resendCredentials = asyncHandler(async (req, res) => {
  const app = await Admission.findById(req.params.id).populate('course').populate({ path: 'student', populate: { path: 'class' } });
  if (!app) { res.status(404); throw new Error('Application not found.'); }
  if (app.status !== 'approved' || !app.student) { res.status(400); throw new Error('Only approved applications with an active trainee account can receive credentials.'); }
  const user = await User.findOne({ student: app.student._id }).select('+password');
  if (!user) { res.status(404); throw new Error('The trainee login account was not found.'); }
  const course = app.course;
  const batch = app.student.class;
  const temporaryPassword = crypto.randomBytes(12).toString('base64url') + 'A7!';
  user.password = temporaryPassword;
  user.mustChangePassword = true;
  await user.save();
  const emailSent = await sendAccountCreatedEmail({ name: app.name, email: app.email, password: temporaryPassword, roleLabel: 'Student', courseDetails: { entryTestRollNumber: app.entryTestRollNumber || '', rollNumber: String(app.student.roll), cnic: app.cnic || '', course: course.title, batch: batch.name, days: (batch.days || []).join(', '), time: batch.startTime && batch.endTime ? `${batch.startTime} - ${batch.endTime}` : '', duration: batch.durationLabel || course.durationLabel || '', location: [batch.campus, batch.city].filter(Boolean).join(', ') } });
  if (!emailSent) return res.status(503).json({ success: false, emailSent: false, message: 'Credentials were reset, but email delivery failed. Check SMTP settings and retry sending credentials.' });
  res.json({ success: true, emailSent: true, message: 'A new temporary password was emailed. The trainee must change it after login.' });
});

module.exports = { publicCourses, submitApplication, listApplications, reviewApplication, resendCredentials };
