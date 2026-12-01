const mongoose = require('mongoose');

// One row per teacher per pay period. `month` is free-text like "August 2026"
// (mirrors Voucher.period's approach) so a school can label pay periods
// however it runs payroll, rather than being forced into calendar months.
const salarySchema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', required: true },
    month: { type: String, required: true, trim: true }, // e.g. "August 2026"
    amount: { type: Number, required: true, min: 0 },

    status: { type: String, enum: ['Paid', 'Unpaid'], default: 'Unpaid' },
    paidDate: { type: Date, default: null },
    method: { type: String, default: null }, // e.g. Cash, Bank Transfer
    paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // admin who marked it paid
    note: { type: String, default: '' },
  },
  { timestamps: true }
);

// One salary record per teacher per pay period - re-running "generate this
// month's payroll" must never create duplicates for a teacher already on it.
salarySchema.index({ teacher: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('Salary', salarySchema);
