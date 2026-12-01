const mongoose = require('mongoose');

const teacherSchema = new mongoose.Schema(
  {
    teacherId: { type: String, required: true, unique: true }, // e.g. TCH-101
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String },
    subject: { type: String, required: true }, // primary subject label
    department: { type: String }, // deprecated - no longer collected on the Add Teacher form, kept for legacy records
    salary: { type: Number, default: 0, min: 0 }, // this teacher's individual monthly salary (PKR) - single source of truth used by the payroll/salary module
    address: { type: String },
    qualification: { type: String },
    joined: { type: Date },
    photo: { type: String, default: null },

    // Classes this teacher is authorized to access. This is the single
    // source of truth for teacher class-authorization on the backend.
    assignedClasses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class' }],

    qrToken: { type: String, unique: true, sparse: true },
    idCardIssuedAt: { type: Date },
    idCardValidUntil: { type: Date },

    status: { type: String, enum: ['Active', 'On Leave', 'Inactive'], default: 'Active' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Teacher', teacherSchema);
