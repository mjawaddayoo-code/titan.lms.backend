const mongoose = require('mongoose');

const examSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    classes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true }],
    date: { type: Date, required: true },
    time: { type: String, required: true },
    duration: { type: String, required: true },
    room: { type: String },
    totalMarks: { type: Number, required: true, min: 1 }, // shown on the printable exam paper
    instructions: { type: String }, // free-text instructions block on the printable exam paper
    // Which teacher created this exam - null for exams created directly by
    // Admin. Used to scope edit/delete to "your own exams" for a teacher
    // (a teacher may create exams, but only for classes/subjects assigned
    // to them - see utils/assertTeacherSubject.js - and may only edit/
    // delete the ones they created themselves, not another teacher's).
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Exam', examSchema);
