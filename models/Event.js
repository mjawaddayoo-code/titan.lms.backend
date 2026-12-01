const mongoose = require('mongoose');

// A school event/notice with flexible audience targeting - broad audiences
// students/teachers. Only the fields relevant to `audience` are expected to
// be populated; the rest stay empty arrays.
const eventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    date: { type: Date, required: true },
    startTime: { type: String }, // e.g. "09:00"
    endTime: { type: String }, // e.g. "11:00"
    location: { type: String },

    audience: {
      type: String,
      enum: ['All', 'Students', 'Teachers', 'Class', 'SpecificStudents', 'SpecificTeachers'],
      default: 'All',
    },
    classes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class' }],
    students: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Student' }],
    teachers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' }],

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Event', eventSchema);
