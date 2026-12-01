const asyncHandler = require('express-async-handler');
const Class = require('../models/Class');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');

// @route   GET /api/classes
// @access  Private (admin, teacher)
const getClasses = asyncHandler(async (req, res) => {
  const classes = await Class.find().populate('classTeacher').sort({ grade: 1, section: 1 });

  const withCounts = await Promise.all(
    classes.map(async (c) => ({
      ...c.toObject(),
      studentCount: await Student.countDocuments({ class: c._id }),
    }))
  );

  res.json({ success: true, items: withCounts });
});

// @route   GET /api/classes/:id
const getClass = asyncHandler(async (req, res) => {
  const classDoc = await Class.findById(req.params.id).populate('classTeacher');
  if (!classDoc) {
    res.status(404);
    throw new Error('Class not found');
  }
  const studentCount = await Student.countDocuments({ class: classDoc._id });
  res.json({ success: true, item: { ...classDoc.toObject(), studentCount } });
});

// @route   POST /api/classes
// @access  Private (admin)
const createClass = asyncHandler(async (req, res) => {
  const { grade, section, room, days, startTime, endTime, durationLabel, campus, city, classTeacher, capacity, isActive, enrollmentOpen, startDate, endDate } = req.body;
  if (!grade || !section) {
    res.status(400);
    throw new Error('grade and section are required');
  }
  const classDoc = await Class.create({
    name: `${grade}-${section}`,
    grade,
    section,
    room, days: Array.isArray(days) ? days : [], startTime: startTime || '', endTime: endTime || '', durationLabel: durationLabel || '', campus: campus || '', city: city || '',
    capacity: Number(capacity) || 0,
    isActive: isActive !== false,
    enrollmentOpen: enrollmentOpen !== false,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    classTeacher: classTeacher || undefined,
  });
  if (classDoc.classTeacher) await Teacher.updateOne({ _id: classDoc.classTeacher }, { $addToSet: { assignedClasses: classDoc._id } });
  res.status(201).json({ success: true, item: classDoc });
});

// @route   PUT /api/classes/:id
// @access  Private (admin)
const updateClass = asyncHandler(async (req, res) => {
  const { grade, section, room, days, startTime, endTime, durationLabel, campus, city, classTeacher, capacity, isActive, enrollmentOpen, startDate, endDate } = req.body;
  const classDoc = await Class.findById(req.params.id);
  if (!classDoc) {
    res.status(404);
    throw new Error('Class not found');
  }
  const previousTeacher = classDoc.classTeacher ? String(classDoc.classTeacher) : '';
  if (grade) classDoc.grade = grade;
  if (section) classDoc.section = section;
  if (grade || section) classDoc.name = `${classDoc.grade}-${classDoc.section}`;
  if (room !== undefined) classDoc.room = room;
  if (days !== undefined) classDoc.days = Array.isArray(days) ? days : [];
  if (startTime !== undefined) classDoc.startTime = startTime || '';
  if (endTime !== undefined) classDoc.endTime = endTime || '';
  if (durationLabel !== undefined) classDoc.durationLabel = durationLabel || '';
  if (campus !== undefined) classDoc.campus = campus || '';
  if (city !== undefined) classDoc.city = city || '';
  if (classTeacher !== undefined) classDoc.classTeacher = classTeacher || undefined;
  if (capacity !== undefined) classDoc.capacity = Math.max(0, Number(capacity) || 0);
  if (isActive !== undefined) classDoc.isActive = Boolean(isActive);
  if (enrollmentOpen !== undefined) classDoc.enrollmentOpen = Boolean(enrollmentOpen);
  if (startDate !== undefined) classDoc.startDate = startDate || undefined;
  if (endDate !== undefined) classDoc.endDate = endDate || undefined;
  await classDoc.save();
  const nextTeacher = classDoc.classTeacher ? String(classDoc.classTeacher) : '';
  if (previousTeacher && previousTeacher !== nextTeacher) await Teacher.updateOne({ _id: previousTeacher }, { $pull: { assignedClasses: classDoc._id } });
  if (nextTeacher) await Teacher.updateOne({ _id: nextTeacher }, { $addToSet: { assignedClasses: classDoc._id } });
  res.json({ success: true, item: classDoc });
});

// @route   DELETE /api/classes/:id
// @access  Private (admin)
const deleteClass = asyncHandler(async (req, res) => {
  const studentCount = await Student.countDocuments({ class: req.params.id });
  if (studentCount > 0) {
    res.status(400);
    throw new Error('Cannot delete a class that still has enrolled students');
  }
  const classDoc = await Class.findByIdAndDelete(req.params.id);
  if (!classDoc) {
    res.status(404);
    throw new Error('Class not found');
  }
  res.json({ success: true, message: 'Class deleted' });
});

module.exports = { getClasses, getClass, createClass, updateClass, deleteClass };
