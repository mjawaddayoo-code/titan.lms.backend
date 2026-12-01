const mongoose = require('mongoose');

// Generic atomic sequence counter. One document per "key" (e.g.
// 'teacherCode', 'studentCode:3' for class number 3, 'voucherNo').
// Incrementing via findOneAndUpdate({$inc}) is a single atomic MongoDB
// operation, so two registrations submitted at the exact same moment can
// never receive the same sequence number - unlike scanning for the
// "highest existing code" for each request, which has a race condition.
// Deleting a Teacher/Student never decrements or resets this counter, so
// a deleted code (e.g. T003) is never reissued - the next registration
// simply continues from the highest sequence number ever handed out.
const counterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  seq: { type: Number, required: true, default: 0 },
});

module.exports = mongoose.model('Counter', counterSchema);
