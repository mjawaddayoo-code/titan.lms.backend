const asyncHandler = require('express-async-handler');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const Class = require('../models/Class');
const Attendance = require('../models/Attendance');
const Result = require('../models/Result');
const Voucher = require('../models/Voucher');
const Subject = require('../models/Subject');

// ---- Dashboard chart aggregations -----------------------------------
// Added to back the 4 charts on the Admin Dashboard (originally mock data
// in the source JSX: ENROLLMENT_TREND, ATTENDANCE_OVERVIEW, FEE_COLLECTION,
// EXAM_PERFORMANCE). Every series below is computed from real documents -
// none of it is hardcoded. Series are additive on the existing
// GET /api/reports/dashboard response (a new `charts` key) so nothing that
// depends on the current `stats` shape breaks.

// Cumulative enrolled-student count at the end of each of the last 6
// calendar months (including the current, in-progress month).
async function getEnrollmentTrend() {
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i -= 1) {
    const cutoff = new Date(now.getFullYear(), now.getMonth() - i + 1, 1); // first day of next month = end of target month
    // eslint-disable-next-line no-await-in-loop
    const count = await Student.countDocuments({ createdAt: { $lt: cutoff } });
    const label = new Date(now.getFullYear(), now.getMonth() - i, 1).toLocaleString('en-US', { month: 'short' });
    months.push({ month: label, students: count });
  }
  return months;
}

// Present-rate (%) for the most recent dates that actually have a student
// attendance session recorded, oldest to newest, capped at 5 (matches the
// original chart's 5-bar layout).
async function getAttendanceOverview() {
  const byDate = await Attendance.aggregate([
    { $match: { type: 'student' } },
    { $unwind: '$records' },
    {
      $group: {
        _id: '$date',
        total: { $sum: 1 },
        present: { $sum: { $cond: [{ $eq: ['$records.status', 'Present'] }, 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  return byDate.slice(-5).map((d) => {
    const dayLabel = new Date(`${d._id}T00:00:00`).toLocaleString('en-US', { weekday: 'short' });
    return { day: dayLabel, present: d.total ? Math.round((d.present / d.total) * 100) : 0 };
  });
}

// Fee collection split by status, weighted by real amounts (not just
// record counts) so the pie reflects money, not just how many invoices
// exist in each bucket.
async function getFeeCollection() {
  const byStatus = await Voucher.aggregate([
    { $group: { _id: '$status', total: { $sum: '$totalAmount' } } },
  ]);
  const grandTotal = byStatus.reduce((sum, s) => sum + s.total, 0);
  if (!grandTotal) return [];
  return byStatus.map((s) => ({ name: s._id, value: Math.round((s.total / grandTotal) * 100) }));
}

// Average score (%) per subject across every recorded Result.
async function getExamPerformance() {
  const bySubject = await Result.aggregate([
    { $group: { _id: '$subject', totalObtained: { $sum: '$obtained' }, totalMax: { $sum: '$total' } } },
  ]);
  if (bySubject.length === 0) return [];

  const subjects = await Subject.find({ _id: { $in: bySubject.map((s) => s._id) } });
  const codeById = new Map(subjects.map((s) => [s._id.toString(), s.code]));

  return bySubject.map((s) => ({
    subject: codeById.get(s._id.toString()) || 'N/A',
    avg: s.totalMax ? Math.round((s.totalObtained / s.totalMax) * 100) : 0,
  }));
}

// @desc    High-level dashboard stats + chart series for the Admin Dashboard
// @route   GET /api/reports/dashboard
// @access  Private (admin)
const getDashboardStats = asyncHandler(async (req, res) => {
  const [totalStudents, totalTeachers, totalClasses] = await Promise.all([
    Student.countDocuments(),
    Teacher.countDocuments(),
    Class.countDocuments(),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const todaySessions = await Attendance.find({ type: 'student', date: today });
  let present = 0;
  let total = 0;
  todaySessions.forEach((s) => {
    s.records.forEach((r) => {
      total += 1;
      if (r.status === 'Present') present += 1;
    });
  });
  const todayAttendance = total ? Math.round((present / total) * 100) : 0;

  const [enrollmentTrend, attendanceOverview, feeCollection, examPerformance] = await Promise.all([
    getEnrollmentTrend(),
    getAttendanceOverview(),
    getFeeCollection(),
    getExamPerformance(),
  ]);

  res.json({
    success: true,
    stats: { totalStudents, totalTeachers, totalClasses, todayAttendance },
    charts: { enrollmentTrend, attendanceOverview, feeCollection, examPerformance },
  });
});

// @desc    Class/subject/date-range scoped report combining attendance + results
// @route   GET /api/reports?classId=&subjectId=&from=&to=
// @access  Private (admin, teacher-if-assigned)
const getReport = asyncHandler(async (req, res) => {
  const { classId, subjectId, from, to } = req.query;

  if (!classId) {
    res.status(400);
    throw new Error('classId is required to scope a report');
  }

  if (req.user.role === 'teacher') {
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    if (!assigned.includes(classId.toString())) {
      res.status(403);
      throw new Error('You are not assigned to this class');
    }
  }

  // Attendance is taken once per day per class - never per-subject - so
  // subjectId only scopes the Results half of this report, not attendance.
  const attendanceFilter = { type: 'student', class: classId };
  if (from || to) {
    attendanceFilter.date = {};
    if (from) attendanceFilter.date.$gte = from;
    if (to) attendanceFilter.date.$lte = to;
  }

  const resultFilter = { class: classId };
  if (subjectId) resultFilter.subject = subjectId;

  const [attendanceSessions, results] = await Promise.all([
    Attendance.find(attendanceFilter).populate('class'),
    Result.find(resultFilter).populate('student subject'),
  ]);

  res.json({ success: true, attendanceSessions, results });
});

module.exports = { getDashboardStats, getReport };
