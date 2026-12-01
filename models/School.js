const mongoose = require('mongoose');

// Singleton document holding centralized branding/config so the admin can
// update the school name/logo once and have it reflected everywhere
// (landing page, sidebars, ID cards, PDFs, footer) via GET /api/school.
const schoolSchema = new mongoose.Schema(
  {
    schoolName: { type: String, default: 'Titan' },
    schoolLogo: { type: String, default: null }, // Cloudinary URL
    schoolAddress: { type: String, default: '' },
    schoolPhone: { type: String, default: '' },
    schoolEmail: { type: String, default: '' },
    schoolWebsite: { type: String, default: '' },
    schoolMotto: { type: String, default: '' },
    academicSession: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('School', schoolSchema);
