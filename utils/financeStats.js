const Voucher = require('../models/Voucher');
const Payment = require('../models/Payment');

// Returns the [start, end] Date bounds of a given calendar day. Accepts a
// 'YYYY-MM-DD' string or defaults to today (server-local time).
function dayRange(dateStr) {
  const base = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  const start = new Date(base);
  start.setHours(0, 0, 0, 0);
  const end = new Date(base);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

function toDateStr(d) {
  return new Date(d).toISOString().slice(0, 10);
}

/**
 * Computes one day's finance summary directly from the real, persisted
 * Voucher (what's owed) and Payment (what was actually collected, and
 * when) collections - deliberately NOT a separate stored "daily snapshot"
 * document. A stored snapshot would have to be kept in sync by hand every
 * time a voucher is edited, backdated, or deleted, and would silently go
 * stale the moment it wasn't. Computing on demand from the transaction
 * data that's already in MongoDB is both simpler and always correct.
 *
 * - totalDue: sum of vouchers whose dueDate falls on this day.
 * - totalReceived: sum of actual Payment transactions received this day
 *   (via the ledger, not the voucher's rollup fields, which only ever hold
 *   the most recent payment).
 * - studentsPaid: distinct students who made a payment this day.
 * - studentsPending: distinct students, among vouchers due this day, who
 *   still owe something as of right now.
 */
async function computeFinanceForDate(dateStr) {
  const { start, end } = dayRange(dateStr);

  const [dueVouchers, paymentsToday] = await Promise.all([
    Voucher.find({ dueDate: { $gte: start, $lte: end } }),
    Payment.find({ paidAt: { $gte: start, $lte: end } })
      .populate({ path: 'student', populate: { path: 'class' } })
      .populate('receivedBy', 'name role')
      .sort({ paidAt: -1 }),
  ]);

  const totalDue = dueVouchers.reduce((sum, v) => sum + v.totalAmount, 0);
  const studentsPending = new Set(
    dueVouchers.filter((v) => v.status !== 'Paid').map((v) => String(v.student))
  );

  const totalReceived = paymentsToday.reduce((sum, p) => sum + p.amount, 0);
  const studentsPaid = new Set(paymentsToday.map((p) => String(p.student?._id || p.student)));

  return {
    date: dateStr || toDateStr(new Date()),
    totalDue,
    totalReceived,
    remaining: Math.max(totalDue - totalReceived, 0),
    studentsPaidCount: studentsPaid.size,
    studentsPendingCount: studentsPending.size,
    transactionCount: paymentsToday.length,
    transactions: paymentsToday.map((p) => ({
      _id: p._id,
      student: p.student ? { _id: p.student._id, name: p.student.name, studentId: p.student.studentId, class: p.student.class } : null,
      amount: p.amount,
      method: p.method,
      receiptNo: p.receiptNo,
      receivedBy: p.receivedBy ? { _id: p.receivedBy._id, name: p.receivedBy.name } : null,
      feeType: p.feeType,
      academicTerm: p.academicTerm,
      paidAt: p.paidAt,
    })),
  };
}

module.exports = { computeFinanceForDate, dayRange, toDateStr };
