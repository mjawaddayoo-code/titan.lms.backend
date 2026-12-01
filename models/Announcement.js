const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true },
    audience: { type: String, enum: ['All', 'Teachers', 'Students', 'Admin'], default: 'All' },
    // Only meaningful when audience === 'Students' - restricts a Students-
    // audience announcement to specific classes. A Teacher is REQUIRED to
    // set this to (a subset of) their own assigned classes - a teacher may
    // never broadcast to classes they don't teach. Admin/Receptionist may
    // leave this empty to reach every student school-wide.
    classes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class' }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Announcement', announcementSchema);
