const asyncHandler = require('express-async-handler');
const Exam = require('../models/Exam');
const { assertTeacherOwnsSubjectInClass } = require('../utils/assertTeacherSubject');

const POPULATE = [{ path: 'subject' }, { path: 'classes' }, { path: 'teacher', select: 'name teacherId subject' }];

// @route   GET /api/exams
// @access  Private (admin: all/filterable, teacher: assigned classes, student: own class)
const getExams = asyncHandler(async (req, res) => {
  const filter = {};

  if (req.user.role === 'teacher') {
    filter.classes = { $in: req.user.teacher.assignedClasses };
  } else if (req.user.role === 'student') {
    filter.classes = req.user.student.class;
  } else if (req.query.classId) {
    filter.classes = req.query.classId;
  }

  const exams = await Exam.find(filter).populate(POPULATE).sort({ date: 1 });
  res.json({ success: true, items: exams });
});

const getExam = asyncHandler(async (req, res) => {
  const exam = await Exam.findById(req.params.id).populate(POPULATE);
  if (!exam) {
    res.status(404);
    throw new Error('Exam not found');
  }
  res.json({ success: true, item: exam });
});

// @desc    Create an exam. Admin can create for any class/subject. A
//          Teacher can also create exams, but ONLY for their own assigned
//          classes AND only for a subject they actually teach in that
//          class (Teacher -> Assigned Class -> Assigned Subject, checked
//          against the Subject model - see utils/assertTeacherSubject.js).
//          A teacher can never create an exam for another teacher's
//          class/subject, even by directly calling this API.
// @route   POST /api/exams
// @access  Private (admin, teacher)
const createExam = asyncHandler(async (req, res) => {
  const { title, subject, classes, date, time, duration, room, totalMarks, instructions } = req.body;
  if (!title || !subject || !classes || !classes.length || !date || !time || !duration || !totalMarks) {
    res.status(400);
    throw new Error('title, subject, classes, date, time, duration and totalMarks are required');
  }

  let teacherId = null;
  if (req.user.role === 'teacher') {
    teacherId = req.user.teacher._id;
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    const unauthorized = classes.filter((c) => !assigned.includes(c.toString()));
    if (unauthorized.length) {
      res.status(403);
      throw new Error('You can only create exams for your assigned classes');
    }
    for (const classId of classes) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await assertTeacherOwnsSubjectInClass(teacherId, subject, classId);
      } catch (err) {
        res.status(err.status || 403);
        throw err;
      }
    }
  }

  const exam = await Exam.create({
    title, subject, classes, date, time, duration, room, totalMarks, instructions, teacher: teacherId,
  });
  res.status(201).json({ success: true, item: await exam.populate(POPULATE) });
});

// @desc    Update an exam. Admin may edit any exam. A teacher may only
//          edit an exam THEY created (never another teacher's, and never
//          one created directly by an Admin) - and if they change the
//          class/subject, the same ownership check as create applies.
// @route   PUT /api/exams/:id
// @access  Private (admin, teacher-own-only)
const updateExam = asyncHandler(async (req, res) => {
  const exam = await Exam.findById(req.params.id);
  if (!exam) {
    res.status(404);
    throw new Error('Exam not found');
  }

  if (req.user.role === 'teacher') {
    if (!exam.teacher || exam.teacher.toString() !== req.user.teacher._id.toString()) {
      res.status(403);
      throw new Error('You can only edit exams you created yourself');
    }
    const nextSubject = req.body.subject || exam.subject;
    const nextClasses = req.body.classes || exam.classes;
    if (req.body.subject || req.body.classes) {
      const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
      const unauthorized = nextClasses.filter((c) => !assigned.includes(c.toString()));
      if (unauthorized.length) {
        res.status(403);
        throw new Error('You can only assign your own classes');
      }
      for (const classId of nextClasses) {
        try {
          // eslint-disable-next-line no-await-in-loop
          await assertTeacherOwnsSubjectInClass(req.user.teacher._id, nextSubject, classId);
        } catch (err) {
          res.status(err.status || 403);
          throw err;
        }
      }
    }
  }

  Object.assign(exam, req.body);
  await exam.save();
  res.json({ success: true, item: await exam.populate(POPULATE) });
});

// @route   DELETE /api/exams/:id
// @access  Private (admin, teacher-own-only)
const deleteExam = asyncHandler(async (req, res) => {
  const exam = await Exam.findById(req.params.id);
  if (!exam) {
    res.status(404);
    throw new Error('Exam not found');
  }

  if (req.user.role === 'teacher' && (!exam.teacher || exam.teacher.toString() !== req.user.teacher._id.toString())) {
    res.status(403);
    throw new Error('You can only delete exams you created yourself');
  }

  await exam.deleteOne();
  res.json({ success: true, message: 'Exam deleted' });
});

module.exports = { getExams, getExam, createExam, updateExam, deleteExam };
