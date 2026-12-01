const asyncHandler = require('express-async-handler');
const Student = require('../models/Student');
const User = require('../models/User');
const Class = require('../models/Class');
const { generateStudentId, generateRollNumber } = require('../utils/generateID');
const { generatePasswordFromName } = require('../utils/generatePassword');
const { signQrToken } = require('../utils/generateQR');
const { getStudentStatsMap, attachStats } = require('../utils/studentStats');
const { sendStudentWelcomeEmail } = require('../utils/email');
const { notifyUser } = require('../utils/notify');
const { paginate } = require('../utils/paginate');

const POPULATE = [{ path: 'class' }];

// @desc    List students. Admin sees all (optionally filtered by ?classId=),
//          scoped to a single class page as required by the Students UI.
//          A teacher may only pass a classId they are assigned to - this is
//          enforced by the authorizeTeacherClass middleware on the route.
// @route   GET /api/students?classId=&search=&status=
// @access  Private (admin, teacher)
const getStudents = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.classId) filter.class = req.query.classId;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    filter.$or = [
      { name: { $regex: req.query.search, $options: 'i' } },
      { studentId: { $regex: req.query.search, $options: 'i' } },
      { email: { $regex: req.query.search, $options: 'i' } },
    ];
  }

  // A teacher with no classId given must never receive the full roster.
  if (req.user.role === 'teacher' && !req.query.classId) {
    filter.class = { $in: req.user.teacher.assignedClasses };
  }

  // Pagination only applies once the caller asks for it (see
  // utils/paginate.js) - the Students table page asks for it; dropdown/
  // search callers elsewhere in the app keep getting the full roster.
  const { page, limit, skip } = paginate(req);
  let query = Student.find(filter).populate(POPULATE).sort({ roll: 1 });
  if (limit) query = query.skip(skip).limit(limit);

  const [students, total] = await Promise.all([query.lean(), Student.countDocuments(filter)]);

  // Real attendance %, grade, and fee status per student - computed from
  // actual Attendance/Result/Fee records (see utils/studentStats.js).
  // Never hardcoded; a student with no underlying records simply gets null
  // for that field, which the frontend renders as an explicit empty state.
  // Only computed for the page actually being returned - no point running
  // stats aggregation for students that won't even be shown.
  const statsMap = await getStudentStatsMap(students.map((s) => s._id));
  const items = students.map((s) => attachStats(s, statsMap));

  res.json({ success: true, count: items.length, total, page, items });
});

// @desc    Get one student
// @route   GET /api/students/:id
// @access  Private (admin, teacher-if-assigned, self)
const getStudent = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id).populate(POPULATE).lean();
  if (!student) {
    res.status(404);
    throw new Error('Student not found');
  }

  if (req.user.role === 'teacher') {
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    if (!assigned.includes(student.class._id.toString())) {
      res.status(403);
      throw new Error('You are not assigned to this student\u2019s class');
    }
  }

  if (req.user.role === 'student' && req.user.student._id.toString() !== student._id.toString()) {
    res.status(403);
    throw new Error('Not authorized to view this student');
  }

  const statsMap = await getStudentStatsMap([student._id]);
  const item = attachStats(student, statsMap);

  res.json({ success: true, item });
});

// @desc    Create a student profile + linked login account + QR token.
//          Parent/Guardian accounts are NEVER auto-created here with a
//          partial form - a parent must already exist as a proper record
//          (created via the dedicated Parent form, see parentController.
//          createParent) and can only be linked to this new student by
//          passing that existing parent's `parentId` (optional). A parent
//          can still end up with several children this way, by linking
//          them to more than one student - either here at student
//          creation, or later from the Parent screen's "Link Children".
// @route   POST /api/students
// @access  Private (admin, receptionist)
const createStudent = asyncHandler(async (req, res) => {
  const {
    name, classId, email, phone, guardian, dob, gender, address,
    admissionDate, session, password, photo, fee,
  } = req.body;

  // Email is intentionally NOT required - young students (KG/Nursery/early
  // grades) often don't have a personal email address. They still get a
  // full login account, keyed by their auto-generated Student ID instead.
  // NOTE: `roll` is deliberately NOT accepted from the request body - it is
  // always auto-generated below (see generateRollNumber) so admin/reception
  // can never manually enter or collide on a roll number.
  if (!name || !classId) {
    res.status(400);
    throw new Error('name and classId are required');
  }

  const classDoc = await Class.findById(classId);
  if (!classDoc) {
    res.status(404);
    throw new Error('Class not found');
  }

  // Class-based, atomically-generated code (e.g. 301 for the 3rd student
  // in Class 3) - see utils/generateID.js. Never manually entered. This is
  // also the student's login ID when they have no email address.
  const studentId = await generateStudentId(classDoc);
  // Sequential within the class (1, 2, 3...) - never manually entered, and
  // guaranteed unique by generateRollNumber (backed by the {class, roll}
  // unique index on the Student model).
  const roll = Number(studentId); // same six-digit sequence as the visible Student ID
  const hasRealEmail = !!(email && email.trim());

  const student = await Student.create({
    studentId,
    name,
    class: classId,
    section: classDoc.section,
    roll,
    email: hasRealEmail ? email.trim().toLowerCase() : null,
    phone,
    guardian,
    dob,
    gender,
    address,
    admissionDate,
    session,
    photo: photo || null,
    // Central fee amount for this student - the single source every other
    // module (vouchers, admin records, reports) reads from.
    fee: fee !== undefined && fee !== '' && Number(fee) >= 0 ? Number(fee) : 0,
  });

  student.qrToken = signQrToken('student', student._id.toString());
  await student.save();

  const finalPassword = password || generatePasswordFromName(name);
  // The User model needs a unique login key regardless of whether the
  // student has a real email - when they don't, this internal placeholder
  // is used ONLY as that unique key. It is never emailed to anyone or
  // treated as a real address (see the hasRealEmail check further below).
  const loginEmail = hasRealEmail ? email.trim().toLowerCase() : `${studentId}@students.titan.internal`;

  let user;
  try {
    user = await User.create({
      name,
      email: loginEmail,
      password: finalPassword,
      role: 'student',
      student: student._id,
    });
  } catch (err) {
    // Never leave an orphan Student profile with no way to log in.
    await student.deleteOne();
    throw err;
  }

  // Best-effort: emails the student their login details ONLY if a real
  // email was provided - per spec, a missing student email must never
  // block creation and must simply be skipped (no error, no synthetic
  // address ever emailed).
  const emailSent = hasRealEmail
    ? await sendStudentWelcomeEmail({ name, email: email.trim().toLowerCase(), password: finalPassword, studentId })
    : false;

  await notifyUser({
    userId: user._id,
    type: 'Registration',
    title: 'Welcome to Titan LMS',
    message: `Your student account (${studentId}) has been created.`,
    link: '/student/dashboard',
  });

  res.status(201).json({
    success: true,
    item: student,
    // loginId is what the student actually types in to sign in - their
    // real email if they have one, otherwise their Student ID (see
    // authController.login, which accepts either). credentials.email is
    // kept for backward compatibility but is the internal placeholder
    // when there's no real email, so the frontend should prefer loginId.
    credentials: { email: user.email, password: finalPassword, loginId: hasRealEmail ? email.trim().toLowerCase() : studentId },
    emailSent,
  });
});

// @desc    Update a student
// @route   PUT /api/students/:id
// @access  Private (admin, receptionist)
const updateStudent = asyncHandler(async (req, res) => {
  // NOTE: `roll` is intentionally not accepted here either - it is never
  // manually editable. If the student is moved to a different class, a
  // fresh roll number for the NEW class is auto-generated below instead
  // (their old roll number belonged to their old class's sequence).
  const { name, classId, email, phone, guardian, dob, gender, address, admissionDate, session, status, photo, fee } = req.body;

  const student = await Student.findById(req.params.id);
  if (!student) {
    res.status(404);
    throw new Error('Student not found');
  }

  if (classId && classId !== student.class.toString()) {
    const classDoc = await Class.findById(classId);
    if (!classDoc) {
      res.status(404);
      throw new Error('Class not found');
    }
    student.class = classId;
    student.section = classDoc.section;
    student.roll = await generateRollNumber(classId);
  }

  if (name) student.name = name;
  if (email) student.email = email;
  if (phone) student.phone = phone;
  if (guardian) student.guardian = guardian;
  if (dob) student.dob = dob;
  if (gender) student.gender = gender;
  if (address) student.address = address;
  if (admissionDate) student.admissionDate = admissionDate;
  if (session) student.session = session;
  if (status) student.status = status;
  if (photo) student.photo = photo;
  // Central fee amount - updating it here only affects future vouchers/fee
  // records; previously issued/paid vouchers keep their original amounts.
  if (fee !== undefined && fee !== '') student.fee = Math.max(0, Number(fee) || 0);

  await student.save();
  res.json({ success: true, item: student });
});

// @desc    Delete a student (and linked user account)
// @route   DELETE /api/students/:id
// @access  Private (admin)
const deleteStudent = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id);
  if (!student) {
    res.status(404);
    throw new Error('Student not found');
  }

  await User.deleteOne({ student: student._id });
  await student.deleteOne();

  res.json({ success: true, message: 'Student deleted' });
});

// @desc    Reset a student's login password to a new auto-generated one
//          (used so the admin/reception can re-print a Welcome Letter with
//          working credentials at any time - the original password is
//          hashed and never recoverable, so "show it again" means issuing
//          a fresh one).
// @route   POST /api/students/:id/reset-password
// @access  Private (admin, receptionist)
const resetStudentPassword = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id).populate(POPULATE);
  if (!student) {
    res.status(404);
    throw new Error('Student not found');
  }
  const user = await User.findOne({ student: student._id });
  if (!user) {
    res.status(404);
    throw new Error('No login account is linked to this student');
  }
  const newPassword = generatePasswordFromName(student.name);
  user.password = newPassword;
  await user.save();

  res.json({
    success: true,
    credentials: {
      email: user.email,
      password: newPassword,
      loginId: user.email.endsWith('@students.titan.internal') ? student.studentId : user.email,
    },
  });
});

// @desc    Self-service: the logged-in student updates their OWN profile
//          picture only. Never accepts a student id from the request - it
//          always resolves to req.user.student, so a student can never edit
//          anyone else's photo (or any other field) through this endpoint.
//          Expects `photo` to already be a hosted URL from
//          POST /api/uploads/photo (file type/size are validated there by
//          multer + Cloudinary's allowed_formats, see uploadMiddleware.js).
//          Also syncs the linked User.avatar so the header/settings avatar
//          (which reads User.avatar, not Student.photo) updates immediately
//          too - keeping the picture consistent everywhere it's shown.
// @route   PUT /api/students/me/photo
// @body    { photo }
// @access  Private (student)
const updateMyPhoto = asyncHandler(async (req, res) => {
  const { photo } = req.body;
  if (!photo || typeof photo !== 'string') {
    res.status(400);
    throw new Error('photo (a hosted image URL) is required');
  }

  const student = await Student.findById(req.user.student._id);
  if (!student) {
    res.status(404);
    throw new Error('Student profile not found');
  }

  student.photo = photo;
  await student.save();

  await User.updateOne({ student: student._id }, { $set: { avatar: photo } });

  res.json({ success: true, photo: student.photo });
});

module.exports = {
  getStudents,
  getStudent,
  createStudent,
  updateStudent,
  deleteStudent,
  resetStudentPassword,
  updateMyPhoto,
};
