const mongoose = require('mongoose');

const submissionSchema = new mongoose.Schema(
  {
    assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    fileUrl: { type: String },
    submittedAt: { type: Date, default: Date.now },
    // How many times this student has submitted this assignment. A student
    // may submit at most twice (see assignmentController.submitAssignment) -
    // the 1st submission creates the row at attemptCount 1, a resubmission
    // (before the deadline) bumps it to 2, and a 3rd attempt is rejected.
    attemptCount: { type: Number, default: 0 },
    grade: { type: String, default: null },
    feedback: { type: String, default: null },
    status: { type: String, enum: ['Submitted', 'Late', 'Graded'], default: 'Submitted' },
  },
  { timestamps: true }
);

submissionSchema.index({ assignment: 1, student: 1 }, { unique: true });

module.exports = mongoose.model('Submission', submissionSchema);
