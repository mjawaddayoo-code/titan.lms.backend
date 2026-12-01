const asyncHandler = require('express-async-handler');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const Attendance = require('../models/Attendance');
const Event = require('../models/Event');
const { computeFinanceForDate } = require('../utils/financeStats');

const todayStr = () => new Date().toISOString().slice(0, 10);

// @desc    Reception dashboard - real counts pulled straight from MongoDB,
//          never hardcoded. A field simply reads 0 if there is no
//          underlying data yet (e.g. no attendance taken today).
//
//          SECURITY: this deliberately does NOT include any outstanding/
//          pending/remaining fee totals - reception is only allowed to see
//          what was actually collected today (see getTodayPayments below
//          for the fee-specific numbers). That is enforced here, not just
//          hidden in the UI: those fields are never placed in this
//          response object in the first place.
// @route   GET /api/reception/dashboard
// @access  Private (admin, receptionist)
const getDashboard = asyncHandler(async (req, res) => {
  const today = todayStr();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);

  const [totalStudents, totalTeachers, todaySessions, todaysEvents, recentStudents, recentTeachers, todaysFinance] =
    await Promise.all([
      Student.countDocuments(),
      Teacher.countDocuments(),
      Attendance.find({ type: 'student', date: today }),
      Event.find({ date: { $gte: startOfToday, $lte: endOfToday } }).sort({ startTime: 1 }),
      Student.find().populate('class').sort({ createdAt: -1 }).limit(5),
      Teacher.find().sort({ createdAt: -1 }).limit(5),
      computeFinanceForDate(),
    ]);

  let present = 0;
  let absent = 0;
  let leave = 0;
  todaySessions.forEach((session) => {
    session.records.forEach((r) => {
      if (r.status === 'Present') present += 1;
      else if (r.status === 'Absent') absent += 1;
      else if (r.status === 'Leave') leave += 1;
    });
  });

  res.json({
    success: true,
    stats: {
      totalStudents,
      totalTeachers,
      todayPresent: present,
      todayAbsent: absent,
      todayLeave: leave,
      // Reception-safe subset of today's finance only - no totalDue,
      // remaining, or studentsPendingCount anywhere in this response.
      todaysFeeCollection: todaysFinance.totalReceived,
      todaysPaidStudentCount: todaysFinance.studentsPaidCount,
      todaysEventCount: todaysEvents.length,
    },
    todaysEvents,
    recentStudents,
    recentTeachers,
  });
});

// @desc    Today's payment collection - reception's restricted finance
//          view. Only ever returns what was actually collected today: the
//          amount, how many distinct students paid, and the itemized
//          transaction list. It NEVER computes or returns totalDue,
//          remaining/outstanding, or studentsPendingCount - those fields
//          simply do not exist on this response, by design, regardless of
//          what the frontend does with it. Full financial totals are only
//          reachable via /api/finance/*, which is mounted admin-only (see
//          routes/financeRoutes.js) - reception has no path to it at all.
// @route   GET /api/reception/payments/today
// @access  Private (admin, receptionist)
const getTodayPayments = asyncHandler(async (req, res) => {
  const finance = await computeFinanceForDate();
  res.json({
    success: true,
    totalReceived: finance.totalReceived,
    studentsPaidCount: finance.studentsPaidCount,
    transactionCount: finance.transactionCount,
    transactions: finance.transactions,
  });
});

// @desc    Unified directory lookup. First tries an exact match on the
//          printed card code (Student.studentId / Teacher.teacherId, e.g.
//          "304" or "T012"). If nothing matches exactly, falls back to a
//          fuzzy search across name / phone / guardian, plus matching a
//          parent's phone number to their children - covering every
//          "search student by ID, card code, name, or parent phone" use
//          case from a single endpoint.
// @route   GET /api/reception/search?q=
// @access  Private (admin, receptionist)
const searchDirectory = asyncHandler(async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) {
    res.status(400);
    throw new Error('A search query (?q=) is required');
  }

  const exact = new RegExp(`^${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  const contains = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

  const [studentByCode, teacherByCode] = await Promise.all([
    Student.findOne({ studentId: exact }).populate('class'),
    Teacher.findOne({ teacherId: exact }).populate('assignedClasses'),
  ]);

  if (studentByCode) {
    return res.json({ success: true, mode: 'exact', type: 'student', item: studentByCode });
  }
  if (teacherByCode) {
    return res.json({ success: true, mode: 'exact', type: 'teacher', item: teacherByCode });
  }


  const [students, teachers] = await Promise.all([
    Student.find({
      $or: [
        { name: contains },
        { phone: contains },
        { guardian: contains },
      ],
    })
      .populate('class')
      .limit(10),
    Teacher.find({ $or: [{ name: contains }, { phone: contains }] }).limit(10),
  ]);

  res.json({ success: true, mode: 'list', students, teachers });
});

module.exports = { getDashboard, getTodayPayments, searchDirectory };
