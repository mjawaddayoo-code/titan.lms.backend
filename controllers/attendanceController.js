const asyncHandler = require('express-async-handler');
const Attendance = require('../models/Attendance');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const { verifyQrToken } = require('../utils/generateQR');

const { ATTENDANCE_STATUSES } = Attendance;

const todayStr = () => new Date().toISOString().slice(0, 10);

const isValidStatus = (status) => ATTENDANCE_STATUSES.includes(status);

// Finds (or lazily creates) the ONE attendance session for a given
// date/class. Schools take attendance once per day in the morning, not
// once per subject - so this is deliberately keyed on date+class only,
// with no subject involved at all. Calling this twice for the same
// date/class always returns the same document (never creates a second
// one), which is what makes "one attendance record per student per day"
// hold even under concurrent requests (backed by the unique index on the
// Attendance model).
const getOrCreateStudentSession = async ({ date, classId, section, takenBy }) => {
  let session = await Attendance.findOne({ type: 'student', date, class: classId });
  if (!session) {
    session = await Attendance.create({
      type: 'student',
      date,
      class: classId,
      section,
      takenBy,
      records: [],
    });
  }
  return session;
};

const getOrCreateTeacherSession = async ({ date, takenBy }) => {
  let session = await Attendance.findOne({ type: 'teacher', date });
  if (!session) {
    session = await Attendance.create({ type: 'teacher', date, takenBy, records: [] });
  }
  return session;
};

// @desc    Mark attendance manually for one or more students in a
//          class/date. Only Receptionist and Admin may call this (see
//          routes/attendanceRoutes.js) - Teacher is intentionally NOT
//          authorized here; teachers can view attendance but never
//          mark/edit/delete it, per the school's permission model.
// @route   POST /api/attendance/mark
// @body    { classId, date?, entries: [{ studentId, status }] }
// @access  Private (admin, receptionist)
const markAttendance = asyncHandler(async (req, res) => {
  const { classId, date, entries } = req.body;

  if (!classId || !entries || !entries.length) {
    res.status(400);
    throw new Error('classId and entries are required');
  }

  const sessionDate = date || todayStr();
  const classDoc = await require('../models/Class').findById(classId);
  if (!classDoc) {
    res.status(404);
    throw new Error('Class not found');
  }

  const session = await getOrCreateStudentSession({
    date: sessionDate,
    classId,
    section: classDoc.section,
    takenBy: req.user._id,
  });

  const badStatus = entries.find((e) => !isValidStatus(e.status));
  if (badStatus) {
    res.status(400);
    throw new Error(`Invalid status "${badStatus.status}" - must be one of ${ATTENDANCE_STATUSES.join(', ')}`);
  }

  entries.forEach(({ studentId, status }) => {
    const existing = session.records.find((r) => r.student && r.student.toString() === studentId);
    if (existing) {
      // Re-marking the same student on the same day updates their single
      // record rather than creating a second one for that day.
      existing.status = status;
      existing.markedBy = req.user._id;
      existing.markedVia = 'Manual';
      existing.markedAt = new Date();
    } else {
      session.records.push({
        student: studentId,
        status,
        markedBy: req.user._id,
        markedVia: 'Manual',
      });
    }
  });

  await session.save();
  res.json({ success: true, item: session });
});

// Resolves either a camera-scanned qrToken (signed JWT) or a manually-typed
// printed ID (Student.studentId / Teacher.teacherId - the human-readable
// code on the physical card, used as the "no camera access" fallback) to
// the same { subjectType, subjectId } shape a real QR payload has.
const resolveSubject = async ({ qrToken, kind, code }) => {
  if (qrToken) {
    try {
      const payload = verifyQrToken(qrToken);
      return { subjectType: payload.subjectType, subjectId: payload.subjectId };
    } catch (err) {
      const e = new Error('Invalid or tampered QR code');
      e.status = 400;
      throw e;
    }
  }

  if (kind && code) {
    if (kind === 'student') {
      const student = await Student.findOne({ studentId: new RegExp(`^${code}$`, 'i') });
      if (!student) {
        const e = new Error(`No student found for ID "${code}"`);
        e.status = 404;
        throw e;
      }
      return { subjectType: 'student', subjectId: student._id.toString() };
    }
    if (kind === 'teacher') {
      const teacher = await Teacher.findOne({ teacherId: new RegExp(`^${code}$`, 'i') });
      if (!teacher) {
        const e = new Error(`No teacher found for ID "${code}"`);
        e.status = 404;
        throw e;
      }
      return { subjectType: 'teacher', subjectId: teacher._id.toString() };
    }
  }

  const e = new Error('Either qrToken, or kind + code, is required');
  e.status = 400;
  throw e;
};

// @desc    Look up (but do NOT mark) a student/teacher by camera-scanned QR
//          token or manually-typed printed ID, so the scanner UI can show
//          who was detected - with real authorization / already-marked
//          state - before the user confirms and actually marks them.
//          Receptionist/Admin only (see routes) - QR marking is a marking
//          action, so it follows the same access rule as manual marking.
// @route   GET /api/attendance/lookup?qrToken=&kind=&code=&classId=&date=
// @access  Private (admin, receptionist)
const lookupPerson = asyncHandler(async (req, res) => {
  const { qrToken, kind, code, classId, date } = req.query;

  let subject;
  try {
    subject = await resolveSubject({ qrToken, kind, code });
  } catch (err) {
    res.status(err.status || 400);
    throw err;
  }

  const sessionDate = date || todayStr();

  if (subject.subjectType === 'student') {
    const student = await Student.findById(subject.subjectId).populate('class');
    if (!student) {
      res.status(404);
      throw new Error('Student not found for this code');
    }

    let alreadyMarked = false;
    if (classId) {
      const session = await Attendance.findOne({ type: 'student', date: sessionDate, class: classId });
      alreadyMarked = !!session && session.records.some((r) => r.student && r.student.toString() === student._id.toString());
    } else {
      // Even without a classId filter, a student can only ever have ONE
      // attendance record for the day - check that directly so "already
      // has attendance today" is caught regardless of which class the
      // scanner UI happens to have selected.
      const session = await Attendance.findOne({ type: 'student', date: sessionDate, 'records.student': student._id });
      alreadyMarked = !!session;
    }

    return res.json({
      success: true,
      kind: 'student',
      person: {
        id: student._id,
        studentId: student.studentId,
        name: student.name,
        roll: student.roll,
        class: student.class.name,
        section: student.section,
        classId: student.class._id,
      },
      unauthorized: false,
      alreadyMarked,
    });
  }

  if (subject.subjectType === 'teacher') {
    if (req.user.role !== 'receptionist' && req.user.role !== 'admin') {
      res.status(403);
      throw new Error('Only reception (or admin) can mark teacher (staff) attendance');
    }
    const teacher = await Teacher.findById(subject.subjectId).populate('assignedClasses');
    if (!teacher) {
      res.status(404);
      throw new Error('Teacher not found for this code');
    }

    const session = await Attendance.findOne({ type: 'teacher', date: sessionDate });
    const alreadyMarked = !!session && session.records.some((r) => r.teacher && r.teacher.toString() === teacher._id.toString());

    return res.json({
      success: true,
      kind: 'teacher',
      person: {
        id: teacher._id,
        teacherId: teacher.teacherId,
        name: teacher.name,
        subject: teacher.subject,
        classes: teacher.assignedClasses.map((c) => c.name),
      },
      unauthorized: false,
      alreadyMarked,
    });
  }

  res.status(400);
  throw new Error('Unrecognized code type');
});

// @desc    Scan a student or teacher QR code (or, as a fallback, look them
//          up by the printed ID on their card) and mark them Present for
//          the day. Receptionist/Admin only - one QR scan = one attendance
//          record for that student for that whole day, never per-subject.
// @route   POST /api/attendance/scan
// @body    { qrToken?, kind?, code?, classId?, date?, status? }
//          Either qrToken (camera) OR kind+code (manual entry) is required.
// @access  Private (admin, receptionist)
const scanAndMark = asyncHandler(async (req, res) => {
  const { qrToken, kind, code, classId, date, status } = req.body;

  const markStatus = status || 'Present';
  if (!isValidStatus(markStatus)) {
    res.status(400);
    throw new Error(`Invalid status "${markStatus}" - must be one of ${ATTENDANCE_STATUSES.join(', ')}`);
  }

  let payload;
  try {
    payload = await resolveSubject({ qrToken, kind, code });
  } catch (err) {
    res.status(err.status || 400);
    throw err;
  }

  const sessionDate = date || todayStr();

  if (payload.subjectType === 'student') {
    const student = await Student.findById(payload.subjectId).populate('class');
    if (!student) {
      res.status(404);
      throw new Error('Student not found for this QR code');
    }

    const resolvedClassId = classId || student.class._id.toString();
    if (student.class._id.toString() !== resolvedClassId.toString()) {
      res.status(400);
      throw new Error(`${student.name} does not belong to the selected class`);
    }

    // A student may only ever have ONE attendance record for the day -
    // check across the whole day first (not just the selected class'
    // session) so a duplicate scan is always rejected, even if the
    // receptionist picked a different class in the dropdown.
    const dayHasRecord = await Attendance.exists({ type: 'student', date: sessionDate, 'records.student': student._id });
    if (dayHasRecord) {
      res.status(409);
      throw new Error(`${student.name} has already been marked for today`);
    }

    const session = await getOrCreateStudentSession({
      date: sessionDate,
      classId: resolvedClassId,
      section: student.class.section,
      takenBy: req.user._id,
    });

    session.records.push({
      student: student._id,
      status: markStatus,
      markedBy: req.user._id,
      markedVia: 'QR',
    });
    await session.save();

    return res.json({
      success: true,
      message: `${student.name} marked ${markStatus}`,
      student: { id: student._id, name: student.name, studentId: student.studentId, class: student.class.name, section: student.section },
    });
  }

  if (payload.subjectType === 'teacher') {
    if (req.user.role !== 'receptionist' && req.user.role !== 'admin') {
      res.status(403);
      throw new Error('Only reception (or admin) can mark teacher (staff) attendance');
    }

    const teacher = await Teacher.findById(payload.subjectId);
    if (!teacher) {
      res.status(404);
      throw new Error('Teacher not found for this QR code');
    }

    const session = await getOrCreateTeacherSession({ date: sessionDate, takenBy: req.user._id });
    const existing = session.records.find((r) => r.teacher && r.teacher.toString() === teacher._id.toString());
    if (existing) {
      res.status(409);
      throw new Error(`${teacher.name} has already been marked for today`);
    }

    session.records.push({
      teacher: teacher._id,
      status: markStatus,
      markedBy: req.user._id,
      markedVia: 'QR',
    });
    await session.save();

    return res.json({
      success: true,
      message: `${teacher.name} marked ${markStatus}`,
      teacher: { id: teacher._id, name: teacher.name, teacherId: teacher.teacherId, subject: teacher.subject },
    });
  }

  res.status(400);
  throw new Error('Unrecognized QR code type');
});

// @desc    Attendance history/sessions, filterable by class and date range.
//          Teacher access is VIEW ONLY and restricted to their own
//          assigned classes - the actual class filter is enforced here on
//          the server (never trust the frontend's selected class alone).
// @route   GET /api/attendance?classId=&from=&to=
// @access  Private (admin, teacher-view-only-if-assigned, receptionist)
const getAttendanceHistory = asyncHandler(async (req, res) => {
  const { classId, from, to } = req.query;
  const filter = { type: 'student' };

  if (classId) filter.class = classId;
  if (from || to) {
    filter.date = {};
    if (from) filter.date.$gte = from;
    if (to) filter.date.$lte = to;
  }

  if (req.user.role === 'teacher') {
    if (classId) {
      const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
      if (!assigned.includes(classId.toString())) {
        res.status(403);
        throw new Error('You are not assigned to this class');
      }
    } else {
      filter.class = { $in: req.user.teacher.assignedClasses };
    }
  }

  const sessions = await Attendance.find(filter)
    .populate('class takenBy records.student records.markedBy')
    .sort({ date: -1 });

  res.json({ success: true, items: sessions });
});

// @desc    A single student's own attendance record (self-service view).
//          A teacher may only view attendance for students in their own
//          assigned classes - enforced here, not just hidden on the
//          frontend.
// @route   GET /api/attendance/student/:studentId
// @access  Private (admin, teacher-if-assigned, self)
const getStudentAttendance = asyncHandler(async (req, res) => {
  const { studentId } = req.params;

  if (req.user.role === 'student' && req.user.student._id.toString() !== studentId) {
    res.status(403);
    throw new Error('Not authorized');
  }

  if (req.user.role === 'teacher') {
    const student = await Student.findById(studentId);
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    if (!assigned.includes(student.class.toString())) {
      res.status(403);
      throw new Error('You can only view attendance for your assigned classes');
    }
  }

  const sessions = await Attendance.find({ type: 'student', 'records.student': studentId })
    .populate('class')
    .sort({ date: -1 });

  const history = sessions.map((s) => ({
    date: s.date,
    class: s.class,
    status: s.records.find((r) => r.student.toString() === studentId).status,
  }));

  const presentCount = history.filter((h) => h.status === 'Present').length;
  const percentage = history.length ? Math.round((presentCount / history.length) * 100) : 0;

  res.json({ success: true, items: history, percentage });
});

module.exports = { markAttendance, scanAndMark, lookupPerson, getAttendanceHistory, getStudentAttendance };
