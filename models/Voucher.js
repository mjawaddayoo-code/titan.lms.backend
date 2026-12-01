const mongoose = require('mongoose');

// A single line item on a voucher, e.g. { label: 'Tuition Fee', amount: 4000 }.
// Kept as a subdocument (no its own _id) since items only ever exist inside
// a voucher and are never queried/referenced on their own.
const voucherItemSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

// Unified fee voucher: one printable, payable document per student per
// billing period (e.g. "August 2026"), bundling every fee head (tuition,
// exam fee, transport, fine, etc.) into a single record instead of one
// separate Fee row per charge. This is what replaces the old Fee model.
const voucherSchema = new mongoose.Schema(
  {
    voucherNo: { type: String, required: true, unique: true }, // e.g. VCH-10045
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },

    // Billing period label shown on the printed voucher, e.g. "August 2026".
    // Free text rather than a Date so schools can label periods however
    // they want (a month, a term, "Admission", etc.).
    period: { type: String, required: true, trim: true },

    items: {
      type: [voucherItemSchema],
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: 'A voucher needs at least one fee item',
      },
    },

    // Denormalized so list/sort/aggregate queries (and the printed total)
    // never have to re-sum items. Kept in sync by the pre-validate hook
    // below every time a voucher is created or saved.
    subtotal: { type: Number, required: true, default: 0 },
    lateFee: { type: Number, default: 0 },
    totalAmount: { type: Number, required: true, default: 0 },

    dueDate: { type: Date, required: true },
    status: { type: String, enum: ['Paid', 'Unpaid', 'Overdue'], default: 'Unpaid' },
    paidDate: { type: Date, default: null },
    paidAmount: { type: Number, default: null },
    paymentMethod: { type: String, default: null }, // e.g. Cash, Card, Bank Transfer
    receiptNo: { type: String, default: null },
  },
  { timestamps: true }
);

voucherSchema.index({ student: 1, period: 1 }, { unique: true });

// Recompute subtotal/totalAmount from items + lateFee any time a voucher is
// saved, so the stored total can never drift from what's actually on it -
// callers just send `items` and `lateFee`, never a hand-typed total.
voucherSchema.pre('validate', function computeTotals(next) {
  const subtotal = (this.items || []).reduce((sum, item) => sum + (item.amount || 0), 0);
  this.subtotal = subtotal;
  this.totalAmount = subtotal + (this.lateFee || 0);
  next();
});

module.exports = mongoose.model('Voucher', voucherSchema);
