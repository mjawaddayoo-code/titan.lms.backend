const mongoose = require('mongoose');

// Single source of truth for valid attendance statuses. Per the school's
// real-world workflow, attendance is taken once in the morning - there is
// no "Late" session-by-session concept anymore, just whether the student
// was Present, Absent, or on Leave for the whole day.
const ATTENDANCE_STATUSES = ['Present', 'Absent', 'Leave'];

// One document per (date, class) "session" for students, or per date for
// staff attendance. Individual marks are embedded as records so a
// duplicate mark for the same person in the same session can be rejected
// atomically.
//
// IMPORTANT: this is intentionally NOT subject-scoped. A school takes
// attendance once per day, in the morning - not once per subject/period -
// so there is exactly one Attendance record per student per calendar day,
// never one per subject. (An earlier version of this schema kept a
// `subject` field and a per-subject unique index; that produced a separate
// attendance row every time a different subject's teacher marked the same
// class, which is not how school attendance works and has been removed.)
const recordSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' },
    status: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    markedVia: { type: String, enum: ['QR', 'Manual'], default: 'Manual' },
    markedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const attendanceSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['student', 'teacher'], required: true, default: 'student' },
    date: { type: String, required: true }, // YYYY-MM-DD, keeps sessions grouped by calendar day
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' }, // required when type === 'student'
    section: { type: String },
    takenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    records: [recordSchema],
  },
  { timestamps: true }
);

// One session per date/class for students, and one per date for teacher
// (staff) attendance - this is what actually enforces "one attendance
// record per student per day" at the database level: a second markAttendance
// call for the same class/date reuses (via findOne) this exact document
// instead of creating a duplicate, and the unique index guarantees Mongo
// itself will reject any code path that tries to insert a second one.
attendanceSchema.index(
  { type: 1, date: 1, class: 1 },
  { unique: true, partialFilterExpression: { type: 'student' } }
);
attendanceSchema.index(
  { type: 1, date: 1 },
  { unique: true, partialFilterExpression: { type: 'teacher' } }
);

module.exports = mongoose.model('Attendance', attendanceSchema);
module.exports.ATTENDANCE_STATUSES = ATTENDANCE_STATUSES;
