const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  guardian: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, required: true, trim: true },
  whatsapp: { type: String, trim: true },
  cnic: { type: String, trim: true },
  address: { type: String, required: true, trim: true },
  dob: Date,
  gender: { type: String, enum: ['Male', 'Female', 'Other'] },
  education: String,
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  // Optional: public applicants only pick a course. The batch is auto-assigned
  // from the course's open batches when staff approve the application.
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
  status: { type: String, enum: ['pending', 'processing', 'approved', 'rejected'], default: 'pending', index: true },
  applicationNo: { type: String, unique: true, sparse: true },
  entryTestRollNumber: { type: String, unique: true, sparse: true, index: true },
  entryTestResult: { type: String, enum: ['unpublished', 'pass', 'fail'], default: 'unpublished', index: true },
  entryTestPublishedAt: Date,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  rejectionReason: String,
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
}, { timestamps: true });
schema.index({ email: 1, course: 1, status: 1 });
module.exports = mongoose.model('AdmissionApplication', schema);
