const asyncHandler = require('express-async-handler');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const School = require('../models/School');
const { signQrToken, generateQrImage } = require('../utils/generateQR');

const oneYearFromNow = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d;
};

// @desc    Get a student's ID card data (front/back fields + QR image)
// @route   GET /api/id-cards/student/:studentId
// @access  Private (admin, teacher-if-assigned, self)
const getStudentIdCard = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId).populate('class');
  if (!student) {
    res.status(404);
    throw new Error('Student not found');
  }

  if (req.user.role === 'student' && req.user.student._id.toString() !== student._id.toString()) {
    res.status(403);
    throw new Error('Not authorized');
  }
  if (req.user.role === 'teacher') {
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    if (!assigned.includes(student.class._id.toString())) {
      res.status(403);
      throw new Error('Not authorized');
    }
  }

  if (!student.qrToken) {
    student.qrToken = signQrToken('student', student._id.toString());
    student.idCardIssuedAt = new Date();
    student.idCardValidUntil = oneYearFromNow();
    await student.save();
  }

  const school = (await School.findOne()) || {};
  const qrImage = await generateQrImage(student.qrToken);

  res.json({
    success: true,
    card: {
      type: 'student',
      studentId: student.studentId,
      name: student.name,
      photo: student.photo,
      class: student.class.name,
      section: student.section,
      roll: student.roll,
      issuedAt: student.idCardIssuedAt,
      validUntil: student.idCardValidUntil,
      qrImage,
      school: {
        name: school.schoolName || 'Titan Training Center',
        logo: school.schoolLogo || null,
        address: school.schoolAddress || '',
        phone: school.schoolPhone || '',
        email: school.schoolEmail || '',
      },
    },
  });
});

// @desc    Get a teacher's ID card data
// @route   GET /api/id-cards/teacher/:teacherId
// @access  Private (admin, self)
const getTeacherIdCard = asyncHandler(async (req, res) => {
  const teacher = await Teacher.findById(req.params.teacherId).populate('assignedClasses');
  if (!teacher) {
    res.status(404);
    throw new Error('Teacher not found');
  }

  if (req.user.role === 'teacher' && req.user.teacher._id.toString() !== teacher._id.toString()) {
    res.status(403);
    throw new Error('Not authorized');
  }

  if (!teacher.qrToken) {
    teacher.qrToken = signQrToken('teacher', teacher._id.toString());
    teacher.idCardIssuedAt = new Date();
    teacher.idCardValidUntil = oneYearFromNow();
    await teacher.save();
  }

  const school = (await School.findOne()) || {};
  const qrImage = await generateQrImage(teacher.qrToken);

  res.json({
    success: true,
    card: {
      type: 'teacher',
      teacherId: teacher.teacherId,
      name: teacher.name,
      photo: teacher.photo,
      subject: teacher.subject,
      classes: teacher.assignedClasses.map((c) => c.name),
      department: teacher.department,
      joined: teacher.joined,
      issuedAt: teacher.idCardIssuedAt,
      validUntil: teacher.idCardValidUntil,
      qrImage,
      school: {
        name: school.schoolName || 'Titan Training Center',
        logo: school.schoolLogo || null,
        address: school.schoolAddress || '',
        phone: school.schoolPhone || '',
        email: school.schoolEmail || '',
      },
    },
  });
});

// @desc    Regenerate a student's QR token (invalidates the old one)
// @route   POST /api/id-cards/student/:studentId/regenerate
// @access  Private (admin)
const regenerateStudentQr = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId);
  if (!student) {
    res.status(404);
    throw new Error('Student not found');
  }
  student.qrToken = signQrToken('student', student._id.toString());
  student.idCardIssuedAt = new Date();
  student.idCardValidUntil = oneYearFromNow();
  await student.save();
  const qrImage = await generateQrImage(student.qrToken);
  res.json({ success: true, qrImage });
});

// @desc    Regenerate a teacher's QR token (invalidates the old one)
// @route   POST /api/id-cards/teacher/:teacherId/regenerate
// @access  Private (admin)
const regenerateTeacherQr = asyncHandler(async (req, res) => {
  const teacher = await Teacher.findById(req.params.teacherId);
  if (!teacher) {
    res.status(404);
    throw new Error('Teacher not found');
  }
  teacher.qrToken = signQrToken('teacher', teacher._id.toString());
  teacher.idCardIssuedAt = new Date();
  teacher.idCardValidUntil = oneYearFromNow();
  await teacher.save();
  const qrImage = await generateQrImage(teacher.qrToken);
  res.json({ success: true, qrImage });
});

// @desc    List all student/teacher ID cards for the Admin ID Cards page
// @route   GET /api/id-cards?type=student|teacher&classId=&search=
// @access  Private (admin)
const listIdCards = asyncHandler(async (req, res) => {
  const { type = 'student', classId, search } = req.query;

  if (type === 'teacher') {
    const filter = {};
    if (search) filter.$or = [{ name: { $regex: search, $options: 'i' } }, { teacherId: { $regex: search, $options: 'i' } }];
    const teachers = await Teacher.find(filter).populate('assignedClasses');
    return res.json({ success: true, items: teachers });
  }

  const filter = {};
  if (classId) filter.class = classId;
  if (search) filter.$or = [{ name: { $regex: search, $options: 'i' } }, { studentId: { $regex: search, $options: 'i' } }];
  const students = await Student.find(filter).populate('class');
  res.json({ success: true, items: students });
});

module.exports = {
  getStudentIdCard,
  getTeacherIdCard,
  regenerateStudentQr,
  regenerateTeacherQr,
  listIdCards,
};
