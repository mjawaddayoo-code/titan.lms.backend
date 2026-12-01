const mongoose = require('mongoose');

const assignmentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    classes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true }],
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', required: true },
    dueDate: { type: Date, required: true },
    attachment: { type: String }, // Cloudinary URL
    status: { type: String, enum: ['Open', 'Closed', 'Grading'], default: 'Open' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Assignment', assignmentSchema);
