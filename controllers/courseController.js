const asyncHandler = require('express-async-handler');
const Course = require('../models/Course');
const crudFactory = require('../utils/crudFactory');

const POPULATE = [
  { path: 'subject' },
  { path: 'classes', populate: { path: 'studentCount' } },
  { path: 'teacher' },
];

const base = crudFactory(Course, {
  populate: POPULATE,
  searchable: ['title'],
  filterable: ['subject', 'teacher'],
});

// @desc    Courses visible to the logged-in student (their class only) or
//          teacher (their assigned classes only).
// @route   GET /api/courses/mine
// @access  Private (teacher, student)
const getMyCourses = asyncHandler(async (req, res) => {
  let filter = {};
  if (req.user.role === 'teacher') {
    filter.classes = { $in: req.user.teacher.assignedClasses };
  } else if (req.user.role === 'student') {
    filter.classes = req.user.student.class;
  }
  const courses = await Course.find(filter).populate(POPULATE);
  res.json({ success: true, items: courses });
});

// crudFactory's generic create/update have no concept of "ownership" - for
// every other role-scoped resource in this app (Quiz, Assignment, Exam,
// Result) a teacher can only create/edit their OWN class+subject records,
// so Course needs that same rule rather than inheriting crudFactory's
// admin-shaped default (which would let any teacher edit any other
// teacher's course by calling the API directly).
const createCourse = asyncHandler(async (req, res) => {
  if (req.user.role === 'teacher') {
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    const unauthorized = (req.body.classes || []).filter((c) => !assigned.includes(c.toString()));
    if (unauthorized.length) {
      res.status(403);
      throw new Error('You can only create courses for your assigned classes');
    }
    req.body.teacher = req.user.teacher._id;
  }
  const course = await Course.create(req.body);
  res.status(201).json({ success: true, item: await course.populate(POPULATE) });
});

const updateCourse = asyncHandler(async (req, res) => {
  const course = await Course.findById(req.params.id);
  if (!course) {
    res.status(404);
    throw new Error('Course not found');
  }
  if (req.user.role === 'teacher') {
    if (!course.teacher || course.teacher.toString() !== req.user.teacher._id.toString()) {
      res.status(403);
      throw new Error('You can only edit courses you created yourself');
    }
    if (req.body.classes) {
      const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
      const unauthorized = req.body.classes.filter((c) => !assigned.includes(c.toString()));
      if (unauthorized.length) {
        res.status(403);
        throw new Error('You can only assign your own classes');
      }
    }
  }
  Object.assign(course, req.body);
  await course.save();
  res.json({ success: true, item: await course.populate(POPULATE) });
});

module.exports = { ...base, getMyCourses, createCourse, updateCourse };
