const asyncHandler = require('express-async-handler');
const Salary = require('../models/Salary');
const Teacher = require('../models/Teacher');
const { notifyUser } = require('../utils/notify');

const POPULATE = { path: 'teacher', select: 'name teacherId email subject department photo' };

// @desc    List salary rows, optionally filtered by pay period.
// @route   GET /api/salaries?month=August%202026
// @access  Private (admin)
const getSalaries = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.month) filter.month = req.query.month;
  const items = await Salary.find(filter).populate(POPULATE).sort({ createdAt: -1 });
  res.json({ success: true, items });
});

// @desc    One-click payroll generation - creates an Unpaid salary row for
//          every active teacher for the given month, skipping any teacher
//          who already has a row for that month (so clicking "Generate"
//          again for the same month is always safe, same pattern as the
//          fee-voucher bulk generator). Each row uses THAT teacher's own
//          configured Teacher.salary - never a single shared amount - so
//          Teacher A on Rs. 40,000 and Teacher B on Rs. 55,000 each get
//          their own correct payroll row from one click. An optional
//          `amount` in the body still works as an override default for any
//          teacher whose own salary hasn't been set yet (0).
// @route   POST /api/salaries/generate
// @body    { month, amount? }
// @access  Private (admin)
const generateForMonth = asyncHandler(async (req, res) => {
  const { month, amount } = req.body;
  if (!month || !month.trim()) {
    res.status(400);
    throw new Error('month is required');
  }

  const teachers = await Teacher.find({ status: { $ne: 'Inactive' } });
  const created = [];
  const skipped = [];

  for (const teacherDoc of teachers) {
    const already = await Salary.findOne({ teacher: teacherDoc._id, month: month.trim() });
    if (already) {
      skipped.push(teacherDoc.name);
      continue;
    }
    const rowAmount = teacherDoc.salary > 0 ? teacherDoc.salary : Number(amount) || 0;
    if (!(rowAmount > 0)) {
      skipped.push(`${teacherDoc.name} (no salary configured)`);
      continue;
    }
    const row = await Salary.create({
      teacher: teacherDoc._id,
      month: month.trim(),
      amount: rowAmount,
    });
    created.push(await row.populate(POPULATE));
  }

  res.status(201).json({ success: true, createdCount: created.length, skippedCount: skipped.length, skipped, items: created });
});

// @desc    Add/adjust a single teacher's salary row for a month (e.g. a
//          different amount than the payroll default, or a teacher missed
//          by the bulk generate).
// @route   POST /api/salaries
// @body    { teacher, month, amount }
// @access  Private (admin)
const createSalary = asyncHandler(async (req, res) => {
  const { teacher, month, amount } = req.body;
  if (!teacher || !month) {
    res.status(400);
    throw new Error('teacher and month are required');
  }

  const teacherDoc = await Teacher.findById(teacher);
  if (!teacherDoc) {
    res.status(404);
    throw new Error('Teacher not found');
  }

  // Defaults to this teacher's own configured salary if no explicit
  // amount is given - avoids the admin having to re-type it every time.
  const rowAmount = amount !== undefined && amount !== '' ? Number(amount) : teacherDoc.salary;
  if (!(rowAmount > 0)) {
    res.status(400);
    throw new Error('A positive amount is required (set this teacher\u2019s salary on their profile, or enter one here)');
  }

  const existing = await Salary.findOne({ teacher, month: month.trim() });
  if (existing) {
    res.status(409);
    throw new Error('This teacher already has a salary row for that month');
  }

  const row = await Salary.create({ teacher, month: month.trim(), amount: rowAmount });
  res.status(201).json({ success: true, item: await row.populate(POPULATE) });
});

// @desc    Mark a teacher's salary as paid for that month. This is the
//          "one click -> marked correctly" action requested for payroll:
//          it stamps who paid it and when, so it can never be confused
//          with an unpaid row again.
// @route   PUT /api/salaries/:id/pay
// @body    { method?, date? }
// @access  Private (admin)
const markSalaryPaid = asyncHandler(async (req, res) => {
  const salary = await Salary.findById(req.params.id);
  if (!salary) {
    res.status(404);
    throw new Error('Salary record not found');
  }

  salary.status = 'Paid';
  salary.paidDate = req.body.date ? new Date(req.body.date) : new Date();
  salary.method = req.body.method || salary.method || 'Cash';
  salary.paidBy = req.user._id;
  await salary.save();

  const populated = await salary.populate(POPULATE);

  const teacherUser = await require('../models/User').findOne({ teacher: salary.teacher }).select('_id');
  if (teacherUser) {
    await notifyUser({
      userId: teacherUser._id,
      type: 'Salary',
      title: 'Salary paid',
      message: `Your salary for ${salary.month} has been marked as paid.`,
      link: '/teacher/settings',
    });
  }

  res.json({ success: true, item: populated });
});

// @desc    Undo a mistaken "mark paid" (back to Unpaid).
// @route   PUT /api/salaries/:id/unpay
// @access  Private (admin)
const markSalaryUnpaid = asyncHandler(async (req, res) => {
  const salary = await Salary.findById(req.params.id);
  if (!salary) {
    res.status(404);
    throw new Error('Salary record not found');
  }
  salary.status = 'Unpaid';
  salary.paidDate = null;
  salary.paidBy = null;
  await salary.save();
  res.json({ success: true, item: await salary.populate(POPULATE) });
});

// @desc    Delete a salary row (e.g. generated for the wrong month).
// @route   DELETE /api/salaries/:id
// @access  Private (admin)
const deleteSalary = asyncHandler(async (req, res) => {
  const salary = await Salary.findByIdAndDelete(req.params.id);
  if (!salary) {
    res.status(404);
    throw new Error('Salary record not found');
  }
  res.json({ success: true, message: 'Salary record deleted' });
});

// @desc    The logged-in teacher's own salary/payroll history - a
//          teacher-facing counterpart to admin-only getSalaries. Never
//          accepts a teacher id from the request - always scoped to
//          req.user.teacher, so a teacher can only ever see their own rows.
// @route   GET /api/salaries/me
// @access  Private (teacher)
const getMySalary = asyncHandler(async (req, res) => {
  const items = await Salary.find({ teacher: req.user.teacher._id }).sort({ createdAt: -1 });
  res.json({ success: true, items });
});

module.exports = {
  getSalaries,
  getMySalary,
  generateForMonth,
  createSalary,
  markSalaryPaid,
  markSalaryUnpaid,
  deleteSalary,
};
