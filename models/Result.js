const mongoose = require('mongoose');

const resultSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    exam: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam' },
    // Free-text on purpose (not a strict enum) so the school can introduce
    // new exam/result types later (e.g. "Monthly Test", "Pre-Board")
    // without a migration - "Mid Term" and "Final Term" are just the two
    // the UI offers by default today.
    term: { type: String, required: true, default: 'Final Term', trim: true },
    session: { type: String }, // e.g. "2025-2026" - academic session this result belongs to
    obtained: { type: Number, required: true },
    total: { type: Number, required: true },
    grade: { type: String, required: true },
  },
  { timestamps: true }
);

// A student can have both a Mid Term AND a Final Term result for the same
// subject/exam - term is part of the uniqueness key so those don't clash.
resultSchema.index({ student: 1, subject: 1, exam: 1, term: 1 }, { unique: true });

module.exports = mongoose.model('Result', resultSchema);
