const asyncHandler = require('express-async-handler');
const Announcement = require('../models/Announcement');

// @desc    List announcements relevant to the logged-in user.
//          - Admin: everything (or ?all=1 explicitly - same as default here).
//          - Receptionist: everything relevant to Admin's view.
//          - Teacher: 'All' audience, plus 'Teachers' audience.
//          - Student: 'All' audience, plus any 'Students' audience
//            announcement that is EITHER school-wide (no classes set) OR
//            explicitly includes the student's own class - a teacher's
//            class-scoped announcement never reaches students outside
//            that class.
// @route   GET /api/announcements
// @access  Private (all roles - filtered to audience relevant to the user)
const getAnnouncements = asyncHandler(async (req, res) => {
  let filter;

  if (req.user.role === 'admin' || req.user.role === 'receptionist') {
    filter = {};
  } else if (req.user.role === 'teacher') {
    filter = { audience: { $in: ['All', 'Teachers'] } };
  } else if (req.user.role === 'student') {
    filter = {
      $or: [
        { audience: { $in: ['All'] } },
        { audience: 'Students', classes: { $size: 0 } },
        { audience: 'Students', classes: req.user.student.class },
      ],
    };
  } else {
    filter = { audience: 'All' };
  }

  const announcements = await Announcement.find(filter)
    .populate('createdBy', 'name role')
    .populate('classes', 'name')
    .sort({ createdAt: -1 });
  res.json({ success: true, items: announcements });
});

// @desc    Create an announcement. A Teacher can ONLY send to classes they
//          teach - the audience is forced to 'Students' and `classes` is
//          required to be a non-empty subset of the teacher's own
//          assignedClasses (a teacher can never broadcast to "All" or to
//          another teacher's class). Admin can send to All students,
//          teachers, or admin. Receptionist can send to all
//          relevant school users (same audience options as Admin).
// @route   POST /api/announcements
// @access  Private (admin, teacher, receptionist)
const createAnnouncement = asyncHandler(async (req, res) => {
  const { title, body } = req.body;
  let { audience, classes } = req.body;

  if (!title || !body) {
    res.status(400);
    throw new Error('title and body are required');
  }

  if (req.user.role === 'teacher') {
    audience = 'Students';
    if (!classes || !classes.length) {
      res.status(400);
      throw new Error('Select at least one of your classes to announce to');
    }
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    const unauthorized = classes.filter((c) => !assigned.includes(c.toString()));
    if (unauthorized.length) {
      res.status(403);
      throw new Error('You can only send announcements to classes you teach');
    }
  } else {
    audience = audience || 'All';
    classes = audience === 'Students' ? classes || [] : [];
  }

  const announcement = await Announcement.create({
    title,
    body,
    audience,
    classes,
    createdBy: req.user._id,
  });
  res.status(201).json({ success: true, item: await announcement.populate('classes', 'name') });
});

// @route   PUT /api/announcements/:id
// @access  Private (admin, owning teacher)
const updateAnnouncement = asyncHandler(async (req, res) => {
  const announcement = await Announcement.findById(req.params.id);
  if (!announcement) {
    res.status(404);
    throw new Error('Announcement not found');
  }
  if (req.user.role === 'teacher') {
    if (announcement.createdBy.toString() !== req.user._id.toString()) {
      res.status(403);
      throw new Error('You can only edit your own announcements');
    }
    if (req.body.classes) {
      const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
      const unauthorized = req.body.classes.filter((c) => !assigned.includes(c.toString()));
      if (unauthorized.length) {
        res.status(403);
        throw new Error('You can only send announcements to classes you teach');
      }
    }
    req.body.audience = 'Students'; // a teacher can never widen their own announcement's audience
  }
  Object.assign(announcement, req.body);
  await announcement.save();
  res.json({ success: true, item: await announcement.populate('classes', 'name') });
});

// @route   DELETE /api/announcements/:id
const deleteAnnouncement = asyncHandler(async (req, res) => {
  const announcement = await Announcement.findById(req.params.id);
  if (!announcement) {
    res.status(404);
    throw new Error('Announcement not found');
  }
  if (req.user.role === 'teacher' && announcement.createdBy.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('You can only delete your own announcements');
  }
  await announcement.deleteOne();
  res.json({ success: true, message: 'Announcement deleted' });
});

module.exports = { getAnnouncements, createAnnouncement, updateAnnouncement, deleteAnnouncement };
