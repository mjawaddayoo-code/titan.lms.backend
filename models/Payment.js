const mongoose = require('mongoose');

// Voucher tracks WHAT'S OWED (one row per fee charge, with rollup
// paidAmount/paidDate/receiptNo fields for "current status"). This model
// tracks each individual PAYMENT EVENT as its own immutable record - which
// is what a real daily finance report needs (exact amount + time received
// each day, who processed it, itemized transaction list), and what
// section 6/7 of the finance spec explicitly asks for. This is additive:
// nothing about the existing Voucher model or its consumers changes.
const paymentSchema = new mongoose.Schema(
  {
    voucher: { type: mongoose.Schema.Types.ObjectId, ref: 'Voucher', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    amount: { type: Number, required: true },
    method: { type: String, default: 'Cash' }, // Cash, Card, Bank Transfer, Online
    receiptNo: { type: String, required: true, unique: true },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // admin/receptionist who processed it
    feeType: { type: String }, // denormalized from the voucher's items, for quick reporting
    academicTerm: { type: String }, // denormalized from voucher.period
    paidAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true }
);

paymentSchema.index({ paidAt: 1 });
paymentSchema.index({ student: 1, paidAt: -1 });

module.exports = mongoose.model('Payment', paymentSchema);
