const asyncHandler = require('express-async-handler');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const Class = require('../models/Class');
const User = require('../models/User');
const { generateTeacherId } = require('../utils/generateID');
const { generatePasswordFromName } = require('../utils/generatePassword');
const { paginate } = require('../utils/paginate');
const { signQrToken } = require('../utils/generateQR');
const { sendTeacherWelcomeEmail } = require('../utils/email');
const { notifyUser } = require('../utils/notify');

const POPULATE = [{ path: 'assignedClasses' }];

// @route   GET /api/teachers
// @access  Private (admin)
const getTeachers = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    filter.$or = [
      { name: { $regex: req.query.search, $options: 'i' } },
      { teacherId: { $regex: req.query.search, $options: 'i' } },
      { subject: { $regex: req.query.search, $options: 'i' } },
    ];
  }
  const { page, limit, skip } = paginate(req);
  let query = Teacher.find(filter).populate(POPULATE).sort({ name: 1 });
  if (limit) query = query.skip(skip).limit(limit);

  const [teachers, total] = await Promise.all([query, Teacher.countDocuments(filter)]);
  res.json({ success: true, count: teachers.length, total, page, items: teachers });
});

// @route   GET /api/teachers/:id
// @access  Private (admin, self)
const getTeacher = asyncHandler(async (req, res) => {
  const teacher = await Teacher.findById(req.params.id).populate(POPULATE);
  if (!teacher) {
    res.status(404);
    throw new Error('Teacher not found');
  }
  if (req.user.role === 'teacher' && req.user.teacher._id.toString() !== teacher._id.toString()) {
    res.status(403);
    throw new Error('Not authorized');
  }
  res.json({ success: true, item: teacher });
});

// @route   POST /api/teachers
// @access  Private (admin)
const createTeacher = asyncHandler(async (req, res) => {
  // NOTE: `password` is intentionally still accepted for backward
  // compatibility (e.g. scripted imports) but the Add Teacher form no
  // longer sends it - the admin never manually types a teacher's login
  // password. If omitted, one is auto-generated below (see
    const { name, email, phone, subject, address, qualification, joined, assignedClasses, salary, password, photo } = req.body;

  if (!name || !email || !subject) {
    res.status(400);
    throw new Error('name, email and subject are required');
  }

  if (assignedClasses && assignedClasses.length) {
    const count = await Class.countDocuments({ _id: { $in: assignedClasses } });
    if (count !== assignedClasses.length) {
      res.status(400);
      throw new Error('One or more assignedClasses ids are invalid');
    }
  }

  const teacherId = await generateTeacherId();

  const teacher = await Teacher.create({
    teacherId,
    name,
    email,
    phone,
    subject,
    address,
    qualification,
    joined,
    assignedClasses: assignedClasses || [],
    // This teacher's individual salary (PKR) - never a shared/global
    // amount, always set explicitly per teacher (defaults to 0 if the
    // admin leaves it blank, editable later from the Teachers screen).
    salary: salary !== undefined && salary !== '' && Number(salary) >= 0 ? Number(salary) : 0,
    photo: photo || null,
  });

  teacher.qrToken = signQrToken('teacher', teacher._id.toString());
  await teacher.save();

  const finalPassword = password || generatePasswordFromName(name);
  let user;
  try {
    user = await User.create({
      name,
      email,
      password: finalPassword,
      role: 'teacher',
      teacher: teacher._id,
    });
  } catch (err) {
    // Never leave an orphan Teacher profile with no way to log in.
    await teacher.deleteOne();
    throw err;
  }

  // Best-effort: emails the teacher their login details if SMTP is
  // configured in .env (see utils/email.js). Never blocks or fails the
  // request if it isn't configured or the send fails.
  const emailSent = await sendTeacherWelcomeEmail({
    name,
    email: user.email,
    password: finalPassword,
    teacherId,
  });

  await notifyUser({
    userId: user._id,
    type: 'Registration',
    title: 'Welcome to Titan LMS',
    message: `Your teacher account (${teacherId}) has been created.`,
    link: '/teacher/dashboard',
  });

  res.status(201).json({
    success: true,
    item: teacher,
    credentials: { email: user.email, password: finalPassword },
    emailSent,
  });
});

// @route   PUT /api/teachers/:id
// @access  Private (admin)
const updateTeacher = asyncHandler(async (req, res) => {
  const { name, email, phone, subject, address, qualification, assignedClasses, salary, status, photo } = req.body;

  const teacher = await Teacher.findById(req.params.id);
  if (!teacher) {
    res.status(404);
    throw new Error('Teacher not found');
  }

  if (assignedClasses) {
    const count = await Class.countDocuments({ _id: { $in: assignedClasses } });
    if (count !== assignedClasses.length) {
      res.status(400);
      throw new Error('One or more assignedClasses ids are invalid');
    }
    teacher.assignedClasses = assignedClasses;
  }

  if (name) teacher.name = name;
  if (email) teacher.email = email;
  if (phone) teacher.phone = phone;
  if (subject) teacher.subject = subject;
  if (address) teacher.address = address;
  if (qualification) teacher.qualification = qualification;
  // Individual salary - editing it here only affects future payroll rows;
  // salary rows already generated for past months keep their original
  // amount (same "edit forward, not backward" rule as Student.fee).
  if (salary !== undefined && salary !== '') teacher.salary = Math.max(0, Number(salary) || 0);
  if (status) teacher.status = status;
  if (photo) teacher.photo = photo;

  await teacher.save();
  res.json({ success: true, item: teacher });
});

// @route   DELETE /api/teachers/:id
// @access  Private (admin)
const deleteTeacher = asyncHandler(async (req, res) => {
  const teacher = await Teacher.findById(req.params.id);
  if (!teacher) {
    res.status(404);
    throw new Error('Teacher not found');
  }
  await User.deleteOne({ teacher: teacher._id });
  await teacher.deleteOne();
  res.json({ success: true, message: 'Teacher deleted' });
});

// @desc    Classes assigned to the logged-in teacher, with live student counts
// @route   GET /api/teachers/me/classes
// @access  Private (teacher)
const getMyClasses = asyncHandler(async (req, res) => {
  // Reload the teacher profile from MongoDB rather than relying on a possibly
  // stale/nested-population shape in the JWT user's populated document.
  const teacherId = req.user.teacher?._id || req.user.teacher;
  const teacher = await Teacher.findById(teacherId).select('assignedClasses');
  if (!teacher) {
    res.status(404);
    throw new Error('Teacher profile not found. Please contact the center administrator.');
  }
  // Older records may store the relationship on Class.classTeacher while newer
  // records use Teacher.assignedClasses. Merge both sources to avoid a false
  // empty-state after a successful teacher login.
  const classIds = (teacher.assignedClasses || []).map((id) => String(id._id || id));
  const legacyAssigned = await Class.find({ classTeacher: teacher._id }).select('_id');
  const allIds = [...new Set([...classIds, ...legacyAssigned.map((c) => String(c._id))])];
  // Backfill the canonical assignment array so all other teacher APIs (attendance,
  // results, assessments) recognize these legacy classTeacher relationships too.
  if (allIds.length !== classIds.length) {
    teacher.assignedClasses = allIds;
    await teacher.save();
  }
  const classes = allIds.length ? await Class.find({ _id: { $in: allIds } }).sort({ grade: 1, section: 1 }) : [];

  const withCounts = await Promise.all(
    classes.map(async (c) => ({
      ...c.toObject(),
      studentCount: await Student.countDocuments({ class: c._id }),
    }))
  );

  res.json({ success: true, items: withCounts });
});

// @desc    Students in one of the teacher's assigned classes. Rejects any
//          classId the teacher does not own, even if passed via query string.
// @route   GET /api/teachers/me/students?classId=
// @access  Private (teacher) - classId ownership enforced by authorizeTeacherClass
const getMyStudents = asyncHandler(async (req, res) => {
  const { classId } = req.query;
  const filter = classId
    ? { class: classId }
    : { class: { $in: req.user.teacher.assignedClasses } };

  const students = await Student.find(filter).populate('class').sort({ roll: 1 });
  res.json({ success: true, count: students.length, items: students });
});

// @desc    Reset a teacher's login password to a new auto-generated one, so
//          the admin can re-print a Welcome Letter with working credentials
//          at any time (the stored password is hashed and never
//          recoverable, so "show it again" means issuing a fresh one).
// @route   POST /api/teachers/:id/reset-password
// @access  Private (admin)
const resetTeacherPassword = asyncHandler(async (req, res) => {
  const teacher = await Teacher.findById(req.params.id);
  if (!teacher) {
    res.status(404);
    throw new Error('Teacher not found');
  }
  const user = await User.findOne({ teacher: teacher._id });
  if (!user) {
    res.status(404);
    throw new Error('No login account is linked to this teacher');
  }
  const newPassword = generatePasswordFromName(teacher.name);
  user.password = newPassword;
  await user.save();

  res.json({ success: true, credentials: { email: user.email, password: newPassword } });
});

// @desc    Self-service: the logged-in teacher updates their OWN profile
//          picture only. Never accepts a teacher id from the request - it
//          always resolves to req.user.teacher, so a teacher can never edit
//          another teacher's photo (or any other field) through this
//          endpoint. Expects `photo` to already be a hosted URL from
//          POST /api/uploads/photo (file type/size validated there, see
//          uploadMiddleware.js). Also syncs the linked User.avatar so the
//          header/settings avatar (which reads User.avatar) updates
//          immediately too - keeping the picture consistent everywhere.
// @route   PUT /api/teachers/me/photo
// @body    { photo }
// @access  Private (teacher)
const updateMyPhoto = asyncHandler(async (req, res) => {
  const { photo } = req.body;
  if (!photo || typeof photo !== 'string') {
    res.status(400);
    throw new Error('photo (a hosted image URL) is required');
  }

  const teacher = await Teacher.findById(req.user.teacher._id);
  if (!teacher) {
    res.status(404);
    throw new Error('Teacher profile not found');
  }

  teacher.photo = photo;
  await teacher.save();

  await User.updateOne({ teacher: teacher._id }, { $set: { avatar: photo } });

  res.json({ success: true, photo: teacher.photo });
});

module.exports = {
  getTeachers,
  getTeacher,
  createTeacher,
  updateTeacher,
  deleteTeacher,
  getMyClasses,
  getMyStudents,
  resetTeacherPassword,
  updateMyPhoto,
};
