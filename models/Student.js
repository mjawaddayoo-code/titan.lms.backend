const mongoose = require('mongoose');

const studentSchema = new mongoose.Schema(
  {
    studentId: { type: String, required: true, unique: true }, // class-based auto-generated code, e.g. "304" - see utils/generateID.js. Also this student's login ID.
    name: { type: String, required: true, trim: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null }, // selected course; batch is stored in class
    section: { type: String, required: true },
    roll: { type: Number, required: true },
    // Optional - young students (KG/Nursery/early grades) often don't have
    // a personal email. When absent, the student still gets a full login
    // account, keyed by their Student ID instead (see authController.login).
    email: { type: String, lowercase: true, trim: true, default: null },
    phone: { type: String },
    guardian: { type: String },
    dob: { type: Date },
    gender: { type: String, enum: ['Male', 'Female', 'Other'] },
    address: { type: String },
    admissionDate: { type: Date },
    session: { type: String }, // e.g. "2025-2026"
    photo: { type: String, default: null }, // Cloudinary URL

    // Single source of truth for this student's fee amount - set when the
    // student is created (or edited later by admin/reception) and read by
    // every other module (voucher generation, admin records,
    // reports) instead of each module keeping its own copy. Changing this
    // only affects future vouchers/fee records; a Voucher snapshots its own
    // item amounts at creation time, so previously issued/paid vouchers are
    // never retroactively altered by a later fee change here.
    fee: { type: Number, default: 0, min: 0 },


    // QR / ID card
    qrToken: { type: String, unique: true, sparse: true }, // signed token encoded in the QR image
    idCardIssuedAt: { type: Date },
    idCardValidUntil: { type: Date },

    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  },
  { timestamps: true }
);

studentSchema.index({ class: 1, roll: 1 }, { unique: true });

module.exports = mongoose.model('Student', studentSchema);
