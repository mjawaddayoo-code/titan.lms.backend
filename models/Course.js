const mongoose = require('mongoose');

const courseSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    classes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class' }],
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' },
    lessons: { type: Number, default: 0 },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    description: { type: String, default: '' },
    imageUrl: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true },
    enrollmentOpen: { type: Boolean, default: true },
    durationLabel: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Course', courseSchema);
