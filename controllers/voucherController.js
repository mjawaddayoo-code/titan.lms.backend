const asyncHandler = require('express-async-handler');
const Voucher = require('../models/Voucher');
const Student = require('../models/Student');
const Payment = require('../models/Payment');
const User = require('../models/User');
const { generateVoucherNo } = require('../utils/generateID');
const { sendVoucherEmail, sendPaymentReceiptEmail } = require('../utils/email');
const { notifyUser } = require('../utils/notify');

// NOTE: every route using this controller is mounted behind
// authorize('admin', 'receptionist') only - see routes/voucherRoutes.js.
// Students/teachers have no route path that reaches this controller at
// instead, which independently verify ownership before ever touching the
// Voucher model, so fee data can never leak into the wrong portal
// regardless of what the frontend does.

const POPULATE = [{ path: 'student' }, { path: 'class' }];

// @desc    List vouchers (optionally filtered)
// @route   GET /api/vouchers?classId=&status=&studentId=
// @access  Private (admin)
const getVouchers = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.classId) filter.class = req.query.classId;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.studentId) filter.student = req.query.studentId;

  const vouchers = await Voucher.find(filter).populate(POPULATE).sort({ dueDate: -1 });
  res.json({ success: true, items: vouchers });
});

// @desc    Get one voucher (for the printable view)
// @route   GET /api/vouchers/:id
// @access  Private (admin)
const getVoucher = asyncHandler(async (req, res) => {
  const voucher = await Voucher.findById(req.params.id).populate(POPULATE);
  if (!voucher) {
    res.status(404);
    throw new Error('Voucher not found');
  }
  res.json({ success: true, item: voucher });
});

// @desc    Create a unified fee voucher for a student - one document that
//          bundles every fee head (tuition, exam fee, transport, fine...)
//          for a single billing period, instead of a separate row per charge.
// @route   POST /api/vouchers
// @access  Private (admin)
const createVoucher = asyncHandler(async (req, res) => {
  const { student, class: classId, period, items, lateFee, dueDate } = req.body;

  if (!student || !classId || !period || !dueDate) {
    res.status(400);
    throw new Error('student, class, period and dueDate are required');
  }
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400);
    throw new Error('At least one fee item is required');
  }
  if (items.some((it) => !it.label || !it.label.trim() || !(Number(it.amount) >= 0))) {
    res.status(400);
    throw new Error('Every fee item needs a label and a non-negative amount');
  }

  const studentDoc = await Student.findById(student);
  if (!studentDoc) {
    res.status(404);
    throw new Error('Student not found');
  }

  const voucherNo = await generateVoucherNo();

  const voucher = await Voucher.create({
    voucherNo,
    student,
    class: classId,
    period,
    items: items.map((it) => ({ label: it.label.trim(), amount: Number(it.amount) })),
    lateFee: lateFee ? Number(lateFee) : 0,
    dueDate,
  });

  const populated = await voucher.populate(POPULATE);

    // voucher is ready. Never blocks/fails voucher creation if SMTP isn't
  // configured or the send fails.
  const recipientEmail = populated.student?.email;
  const emailSent = await sendVoucherEmail({
    to: recipientEmail,
    studentName: populated.student?.name,
    voucherNo,
    amount: populated.totalAmount,
    dueDate: new Date(populated.dueDate).toLocaleDateString(),
    status: populated.status,
  });

  res.status(201).json({ success: true, item: populated, emailSent });
});

// @desc    One-click fee voucher generation across ALL classes and batches - creates
//          the same voucher (period, items, dueDate, lateFee) for every
//          active student in the class in a single request, instead of the
//          admin opening the "Add Voucher" form once per student. Students
//          who already have a voucher for that period are silently skipped
//          (the unique {student, period} index on Voucher is what a repeat
//          click of this button would otherwise collide with), so clicking
//          "Generate" again for the same class/period is always safe.
// @route   POST /api/vouchers/bulk-class
// @body    { period, items, lateFee?, dueDate }
// @access  Private (admin, receptionist)
const bulkGenerateForClass = asyncHandler(async (req, res) => {
  const { classId, period, items, lateFee, dueDate } = req.body;

  if (!period || !dueDate) {
    res.status(400);
    throw new Error('period and dueDate are required');
  }
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400);
    throw new Error('At least one fee item is required');
  }
  if (items.some((it) => !it.label || !it.label.trim() || !(Number(it.amount) >= 0))) {
    res.status(400);
    throw new Error('Every fee item needs a label and a non-negative amount');
  }

  // Bulk generation intentionally spans every class and batch. Each voucher
  // keeps the class attached to that individual student, not a single selected class.
  const students = await Student.find({ status: 'Active' });
  if (students.length === 0) {
    res.status(404);
    throw new Error('No active students found across any class');
  }

  const cleanItems = items.map((it) => ({ label: it.label.trim(), amount: Number(it.amount) }));
  const cleanLateFee = lateFee ? Number(lateFee) : 0;

  const created = [];
  const skipped = [];

  for (const studentDoc of students) {
    const already = await Voucher.findOne({ student: studentDoc._id, period });
    if (already) {
      skipped.push(studentDoc.name);
      continue;
    }
    const voucherNo = await generateVoucherNo();
    const voucher = await Voucher.create({
      voucherNo,
      student: studentDoc._id,
      class: studentDoc.class,
      period,
      items: cleanItems,
      lateFee: cleanLateFee,
      dueDate,
    });
    const populated = await voucher.populate(POPULATE);
    const recipientEmail = populated.student?.email;
    // Best-effort per-student email, same as the single-voucher flow - never
    // blocks the bulk run if SMTP isn't configured or one send fails.
    await sendVoucherEmail({
      to: recipientEmail,
      studentName: populated.student?.name,
      voucherNo,
      amount: populated.totalAmount,
      dueDate: new Date(populated.dueDate).toLocaleDateString(),
      status: populated.status,
    });
    created.push(populated);
  }

  res.status(201).json({
    success: true,
    createdCount: created.length,
    skippedCount: skipped.length,
    skipped,
    items: created,
  });
});

// @desc    One-click fee voucher generation for a SINGLE student - no form
//          to fill in. Reads the student's central, configured fee amount
//          (Student.fee - the single source of truth kept in sync by
//          studentController.createStudent/updateStudent) and issues a
//          voucher for it for the current billing period (calendar month),
//          due at the end of that month. If this student already has a
//          voucher for the current period (e.g. this button was clicked
//          twice, or a voucher already exists from elsewhere), that
//          existing voucher is returned instead of erroring - same
//          idempotent "safe to click again" behaviour as bulk-class.
// @route   POST /api/vouchers/quick/:studentId
// @access  Private (admin, receptionist)
const quickGenerateVoucher = asyncHandler(async (req, res) => {
  const studentDoc = await Student.findById(req.params.studentId);
  if (!studentDoc) {
    res.status(404);
    throw new Error('Student not found');
  }
  if (!(studentDoc.fee > 0)) {
    res.status(400);
    throw new Error('This student has no fee amount configured yet - set it on the student\u2019s profile first');
  }

  const now = new Date();
  const period = now.toLocaleString('en-US', { month: 'long', year: 'numeric' }); // e.g. "August 2026"
  const dueDate = new Date(now.getFullYear(), now.getMonth() + 1, 0); // last day of this month

  const existing = await Voucher.findOne({ student: studentDoc._id, period }).populate(POPULATE);
  if (existing) {
    return res.json({ success: true, item: existing, alreadyExisted: true });
  }

  const voucherNo = await generateVoucherNo();
  const voucher = await Voucher.create({
    voucherNo,
    student: studentDoc._id,
    class: studentDoc.class,
    period,
    items: [{ label: 'Tuition Fee', amount: studentDoc.fee }],
    dueDate,
  });

  const populated = await voucher.populate(POPULATE);
  const recipientEmail = populated.student?.email;
  const emailSent = await sendVoucherEmail({
    to: recipientEmail,
    studentName: populated.student?.name,
    voucherNo,
    amount: populated.totalAmount,
    dueDate: new Date(populated.dueDate).toLocaleDateString(),
    status: populated.status,
  });

  res.status(201).json({ success: true, item: populated, alreadyExisted: false, emailSent });
});

// @desc    Update a voucher's items/period/due date etc. (not its paid state -
//          use PUT /:id/pay for that so paidDate/receiptNo stay consistent)
// @route   PUT /api/vouchers/:id
// @access  Private (admin)
const updateVoucher = asyncHandler(async (req, res) => {
  const voucher = await Voucher.findById(req.params.id);
  if (!voucher) {
    res.status(404);
    throw new Error('Voucher not found');
  }

  const { period, items, lateFee, dueDate, status } = req.body;

  if (items) {
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400);
      throw new Error('At least one fee item is required');
    }
    voucher.items = items.map((it) => ({ label: it.label.trim(), amount: Number(it.amount) }));
  }
  if (period) voucher.period = period;
  if (lateFee !== undefined) voucher.lateFee = Number(lateFee) || 0;
  if (dueDate) voucher.dueDate = dueDate;
  if (status) voucher.status = status;

  await voucher.save();
  const populated = await voucher.populate(POPULATE);
  res.json({ success: true, item: populated });
});

// @desc    Record a payment against a voucher - supports partial payments.
//          Accumulates paidAmount across multiple calls; status only flips
//          to 'Paid' once the cumulative paidAmount reaches totalAmount.
// @route   PUT /api/vouchers/:id/pay
// @body    { amount?, method?, date? }  (amount defaults to the remaining balance)
// @access  Private (admin, receptionist)
const markPaid = asyncHandler(async (req, res) => {
  const voucher = await Voucher.findById(req.params.id).populate(POPULATE);
  if (!voucher) {
    res.status(404);
    throw new Error('Voucher not found');
  }

  const alreadyPaid = voucher.paidAmount || 0;
  const remaining = voucher.totalAmount - alreadyPaid;
  const amount = req.body.amount !== undefined ? Number(req.body.amount) : remaining;

  if (!(amount > 0)) {
    res.status(400);
    throw new Error('Payment amount must be greater than 0');
  }
  if (amount > remaining + 0.0001) {
    res.status(400);
    throw new Error(`Payment of ${amount} exceeds the remaining balance of ${remaining}`);
  }

  voucher.paidAmount = Math.round((alreadyPaid + amount) * 100) / 100;
  voucher.paymentMethod = req.body.method || voucher.paymentMethod || 'Cash';
  voucher.paidDate = req.body.date ? new Date(req.body.date) : new Date();
  voucher.receiptNo = `RCPT-${Date.now().toString().slice(-8)}`;
  voucher.status = voucher.paidAmount >= voucher.totalAmount ? 'Paid' : 'Unpaid';
  await voucher.save();

  // Record this specific payment event as its own immutable transaction -
  // this (not the voucher's rollup paidAmount/paidDate fields, which only
  // ever hold the LATEST payment) is what the admin/reception finance
  // dashboards aggregate "received today" and the transaction list from.
  await Payment.create({
    voucher: voucher._id,
    student: voucher.student._id || voucher.student,
    amount,
    method: voucher.paymentMethod,
    receiptNo: voucher.receiptNo,
    receivedBy: req.user._id,
    feeType: (voucher.items || []).map((it) => it.label).join(', '),
    academicTerm: voucher.period,
    paidAt: voucher.paidDate,
  });

  const recipientEmail = voucher.student?.email;
  const emailSent = await sendPaymentReceiptEmail({
    to: recipientEmail,
    studentName: voucher.student?.name,
    voucherNo: voucher.voucherNo,
    receiptNo: voucher.receiptNo,
    amount,
    method: voucher.paymentMethod,
    date: voucher.paidDate.toLocaleDateString(),
  });


  res.json({ success: true, item: voucher, emailSent });
});

// @desc    Delete a voucher (and its payment transaction history)
// @route   DELETE /api/vouchers/:id
// @access  Private (admin)
const deleteVoucher = asyncHandler(async (req, res) => {
  const voucher = await Voucher.findByIdAndDelete(req.params.id);
  if (!voucher) {
    res.status(404);
    throw new Error('Voucher not found');
  }
  await Payment.deleteMany({ voucher: voucher._id });
  res.json({ success: true, message: 'Voucher deleted' });
});

module.exports = {
  bulkGenerateForClass,
  quickGenerateVoucher,
  getVouchers,
  getVoucher,
  createVoucher,
  updateVoucher,
  markPaid,
  deleteVoucher,
};
