const mongoose = require('mongoose');

// One reusable notification system for every feature that needs to tell a
// user something happened (registration, fee voucher, fee payment,
// attendance, event, announcement, exam, result) - rather than each
// feature growing its own bespoke "inbox".
const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: ['Registration', 'FeeVoucher', 'FeePayment', 'Attendance', 'Event', 'Announcement', 'Exam', 'Result', 'Message', 'Salary'],
      required: true,
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String, default: null },     read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
