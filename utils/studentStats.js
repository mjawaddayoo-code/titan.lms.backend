const Attendance = require('../models/Attendance');
const Result = require('../models/Result');
const Voucher = require('../models/Voucher');

// Same threshold scheme the original JSX used when it computed a letter
// grade from a percentage in its mock Results page.
function gradeFromPct(pct) {
  if (pct >= 85) return 'A+';
  if (pct >= 75) return 'A';
  if (pct >= 65) return 'B';
  return 'C';
}

// Given a list of Student ObjectIds, returns a Map keyed by student id
// string -> { attendancePct: number|null, grade: string|null, feeStatus: string|null }
// Any student with no underlying records for a given metric gets null for
// that metric - never a fabricated number.
async function getStudentStatsMap(studentIds) {
  if (!studentIds.length) return new Map();

  const [attendanceRows, resultRows, feeRows] = await Promise.all([
    Attendance.aggregate([
      { $match: { type: 'student' } },
      { $unwind: '$records' },
      { $match: { 'records.student': { $in: studentIds } } },
      {
        $group: {
          _id: '$records.student',
          total: { $sum: 1 },
          present: { $sum: { $cond: [{ $eq: ['$records.status', 'Present'] }, 1, 0] } },
        },
      },
    ]),
    Result.aggregate([
      { $match: { student: { $in: studentIds } } },
      { $group: { _id: '$student', totalObtained: { $sum: '$obtained' }, totalMax: { $sum: '$total' } } },
    ]),
    Voucher.find({ student: { $in: studentIds } }).select('student status'),
  ]);

  const map = new Map();

  attendanceRows.forEach((r) => {
    const key = r._id.toString();
    const pct = r.total ? Math.round((r.present / r.total) * 100) : null;
    map.set(key, { ...(map.get(key) || {}), attendancePct: pct });
  });

  resultRows.forEach((r) => {
    const key = r._id.toString();
    const pct = r.totalMax ? Math.round((r.totalObtained / r.totalMax) * 100) : null;
    map.set(key, { ...(map.get(key) || {}), grade: pct !== null ? gradeFromPct(pct) : null });
  });

  // Fee status priority per student: Overdue > Unpaid > Paid (worst-case
  // status wins, same logic a school office would use to flag a student).
  const feeByStudent = new Map();
  feeRows.forEach((f) => {
    const key = f.student.toString();
    const existing = feeByStudent.get(key);
    const priority = { Overdue: 3, Unpaid: 2, Paid: 1 };
    if (!existing || priority[f.status] > priority[existing]) {
      feeByStudent.set(key, f.status);
    }
  });
  feeByStudent.forEach((status, key) => {
    map.set(key, { ...(map.get(key) || {}), feeStatus: status });
  });

  return map;
}

function attachStats(studentPlainObject, statsMap) {
  const stats = statsMap.get(studentPlainObject._id.toString()) || {};
  return {
    ...studentPlainObject,
    attendancePct: stats.attendancePct ?? null,
    grade: stats.grade ?? null,
    feeStatus: stats.feeStatus ?? null,
  };
}

module.exports = { getStudentStatsMap, attachStats, gradeFromPct };
