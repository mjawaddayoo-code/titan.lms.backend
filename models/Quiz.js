const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema(
  {
    text: { type: String, required: true },
    options: [{ type: String, required: true }],
    correctOptionIndex: { type: Number, required: true },
    marks: { type: Number, default: 1 },
  },
  { _id: false }
);

const quizSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    classes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true }],
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', required: true },
    questions: [questionSchema],
    duration: { type: Number, required: true }, // minutes
    date: { type: Date, required: true },
    status: { type: String, enum: ['Scheduled', 'Ongoing', 'Completed'], default: 'Scheduled' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Quiz', quizSchema);
