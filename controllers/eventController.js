const asyncHandler = require('express-async-handler');
const Event = require('../models/Event');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const User = require('../models/User');
const { sendEventEmail } = require('../utils/email');
const { notifyUsers } = require('../utils/notify');

const POPULATE = [{ path: 'classes' }, { path: 'students' }, { path: 'teachers' }, { path: 'createdBy', select: 'name role' }];

// @desc    List events relevant to the logged-in user's role/audience.
//          Admin/receptionist see everything (their own management view).
// @route   GET /api/events
// @access  Private (all roles)
const getEvents = asyncHandler(async (req, res) => {
  const { role, teacher, student } = req.user;

  let filter = {};
  if (role === 'admin' || role === 'receptionist') {
    filter = {}; // full management view
  } else if (role === 'teacher') {
    filter = { $or: [{ audience: { $in: ['All', 'Teachers'] } }, { audience: 'SpecificTeachers', teachers: teacher._id }] };
  } else if (role === 'student') {
    filter = {
      $or: [
        { audience: { $in: ['All', 'Students'] } },
        { audience: 'Class', classes: student.class },
        { audience: 'SpecificStudents', students: student._id },
      ],
    };
  }

  const events = await Event.find(filter).populate(POPULATE).sort({ date: 1 });
  res.json({ success: true, items: events });
});

// @desc    Create an event and best-effort notify/email the target audience.
// @route   POST /api/events
// @access  Private (admin, receptionist)
const createEvent = asyncHandler(async (req, res) => {
  const { title, description, date, startTime, endTime, location, audience, classes, students, teachers } = req.body;

  if (!title || !date) {
    res.status(400);
    throw new Error('title and date are required');
  }

  const event = await Event.create({
    title,
    description,
    date,
    startTime,
    endTime,
    location,
    audience: audience || 'All',
    classes: classes || [],
    students: students || [],
    teachers: teachers || [],
    createdBy: req.user._id,
  });

  // Resolve recipient Users based on audience, then best-effort email +
  // in-app-notify all of them. Never blocks/fails event creation.
  try {
    const recipientUserIds = [];
    const recipientEmails = [];

    const addStudentUsers = async (studentIds) => {
      const users = await User.find({ student: { $in: studentIds } });
      users.forEach((u) => { recipientUserIds.push(u._id); recipientEmails.push(u.email); });
    };
    const addTeacherUsers = async (teacherIds) => {
      const users = await User.find({ teacher: { $in: teacherIds } });
      users.forEach((u) => { recipientUserIds.push(u._id); recipientEmails.push(u.email); });
    };

    if (event.audience === 'All') {
      const [studentUsers, teacherUsers] = await Promise.all([
        User.find({ role: 'student' }),
        User.find({ role: 'teacher' }),
      ]);
      [...studentUsers, ...teacherUsers].forEach((u) => { recipientUserIds.push(u._id); recipientEmails.push(u.email); });
    } else if (event.audience === 'Students') {
      const users = await User.find({ role: 'student' });
      users.forEach((u) => { recipientUserIds.push(u._id); recipientEmails.push(u.email); });
    } else if (event.audience === 'Teachers') {
      const users = await User.find({ role: 'teacher' });
      users.forEach((u) => { recipientUserIds.push(u._id); recipientEmails.push(u.email); });
    } else if (event.audience === 'Class' && event.classes.length) {
      const studentsInClasses = await Student.find({ class: { $in: event.classes } }).distinct('_id');
      await addStudentUsers(studentsInClasses);
    } else if (event.audience === 'SpecificStudents' && event.students.length) {
      await addStudentUsers(event.students);
    } else if (event.audience === 'SpecificTeachers' && event.teachers.length) {
      await addTeacherUsers(event.teachers);
    }

    await notifyUsers(recipientUserIds, {
      type: 'Event',
      title: `New event: ${event.title}`,
      message: `${event.title} on ${new Date(event.date).toLocaleDateString()}${event.location ? ` at ${event.location}` : ''}.`,
      link: '/events',
    });

    // Best-effort emails - fire sequentially-await'd but don't let one bad
    // address block the rest; sendEventEmail itself never throws.
    await Promise.all(
      [...new Set(recipientEmails)].map((to) =>
        sendEventEmail({
          to,
          title: event.title,
          description: event.description,
          date: new Date(event.date).toLocaleDateString(),
          startTime: event.startTime,
          endTime: event.endTime,
          location: event.location,
        })
      )
    );
  } catch (err) {
    console.error('[createEvent] Failed to notify recipients:', err.message);
  }

  const populated = await event.populate(POPULATE);
  res.status(201).json({ success: true, item: populated });
});

// @desc    Update an event
// @route   PUT /api/events/:id
// @access  Private (admin, receptionist, owning creator)
const updateEvent = asyncHandler(async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) {
    res.status(404);
    throw new Error('Event not found');
  }
  if (req.user.role !== 'admin' && event.createdBy.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('You can only edit events you created');
  }
  Object.assign(event, req.body);
  await event.save();
  const populated = await event.populate(POPULATE);
  res.json({ success: true, item: populated });
});

// @desc    Delete an event
// @route   DELETE /api/events/:id
// @access  Private (admin, receptionist, owning creator)
const deleteEvent = asyncHandler(async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) {
    res.status(404);
    throw new Error('Event not found');
  }
  if (req.user.role !== 'admin' && event.createdBy.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('You can only delete events you created');
  }
  await event.deleteOne();
  res.json({ success: true, message: 'Event deleted' });
});

module.exports = { getEvents, createEvent, updateEvent, deleteEvent };
