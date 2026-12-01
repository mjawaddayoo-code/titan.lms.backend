const mongoose = require('mongoose');

const classSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // e.g. "10-A"
    grade: { type: String, required: true },
    section: { type: String, required: true },
    classTeacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' },
    room: { type: String, trim: true, default: '' },
    // Training-center batch schedule; each batch under one course can differ.
    days: [{ type: String, enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] }],
    startTime: { type: String, trim: true, default: '' }, // e.g. 12:00
    endTime: { type: String, trim: true, default: '' }, // e.g. 14:00
    durationLabel: { type: String, trim: true, default: '' }, // e.g. 3 months
    campus: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    capacity: { type: Number, default: 0, min: 0 }, // 0 means unlimited
    isActive: { type: Boolean, default: true },
    enrollmentOpen: { type: Boolean, default: true },
    startDate: { type: Date },
    endDate: { type: Date },
  },
  { timestamps: true }
);

classSchema.index({ grade: 1, section: 1 }, { unique: true });

// Virtual: number of students currently in this class (computed on demand, not stored).
classSchema.virtual('studentCount', {
  ref: 'Student',
  localField: '_id',
  foreignField: 'class',
  count: true,
});
classSchema.set('toJSON', { virtuals: true });
classSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Class', classSchema);
