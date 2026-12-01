const asyncHandler = require('express-async-handler');
const Assignment = require('../models/Assignment');
const Submission = require('../models/Submission');
const { assertTeacherOwnsSubjectInClass } = require('../utils/assertTeacherSubject');

const POPULATE = [{ path: 'subject' }, { path: 'classes' }, { path: 'teacher' }];

// @route   GET /api/assignments
// @access  Private (admin: all, teacher: own, student: own class)
const getAssignments = asyncHandler(async (req, res) => {
  const filter = {};

  if (req.user.role === 'teacher') {
    filter.teacher = req.user.teacher._id;
  } else if (req.user.role === 'student') {
    filter.classes = req.user.student.class;
  } else if (req.query.classId) {
    filter.classes = req.query.classId;
  }

  const assignments = await Assignment.find(filter).populate(POPULATE).sort({ dueDate: 1 }).lean();

  // isClosed: true once either the deadline has passed or the teacher
  // explicitly closed it - the single source the frontend uses to disable
  // the Submit button, mirroring exactly what submitAssignment enforces
  // server-side (never trust a stale/cached deadline on the client alone).
  const now = new Date();
  let items = assignments.map((a) => ({ ...a, isClosed: a.status === 'Closed' || now > new Date(a.dueDate) }));

  // For a student, attach their OWN submission (attemptCount, status,
  // submittedAt) to each assignment so the UI can show "Submitted (1/2)",
  // disable the button once attemptCount reaches 2, and never again show a
  // blank "not submitted yet" state right after they just submitted (the
  // bug this was fixing - submissions not appearing correctly).
  if (req.user.role === 'student') {
    const subs = await Submission.find({
      assignment: { $in: items.map((a) => a._id) },
      student: req.user.student._id,
    }).lean();
    const byAssignment = new Map(subs.map((s) => [s.assignment.toString(), s]));
    items = items.map((a) => ({ ...a, mySubmission: byAssignment.get(a._id.toString()) || null }));
  }

  res.json({ success: true, items });
});

// @route   GET /api/assignments/:id
const getAssignment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id).populate(POPULATE);
  if (!assignment) {
    res.status(404);
    throw new Error('Assignment not found');
  }
  res.json({ success: true, item: assignment });
});

// @route   POST /api/assignments
// @access  Private (teacher, admin)
const createAssignment = asyncHandler(async (req, res) => {
  const { title, description, subject, classes, dueDate, attachment } = req.body;

  if (!title || !subject || !classes || !classes.length || !dueDate) {
    res.status(400);
    throw new Error('title, subject, classes and dueDate are required');
  }

  if (req.user.role === 'teacher') {
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    const unauthorized = classes.filter((c) => !assigned.includes(c.toString()));
    if (unauthorized.length) {
      res.status(403);
      throw new Error('You can only create assignments for your assigned classes');
    }
    // Precise check: not just "some class I'm assigned to", but "I am
    // actually the teacher of THIS subject in EACH of these classes"
    // (Teacher -> Assigned Class -> Assigned Subject, per the mandatory
    // permission model - see utils/assertTeacherSubject.js).
    for (const classId of classes) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await assertTeacherOwnsSubjectInClass(req.user.teacher._id, subject, classId);
      } catch (err) {
        res.status(err.status || 403);
        throw err;
      }
    }
  }

  const assignment = await Assignment.create({
    title,
    description,
    subject,
    classes,
    dueDate,
    attachment,
    teacher: req.user.role === 'teacher' ? req.user.teacher._id : req.body.teacher,
  });

  res.status(201).json({ success: true, item: assignment });
});

// @route   PUT /api/assignments/:id
// @access  Private (teacher-owner, admin)
const updateAssignment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id);
  if (!assignment) {
    res.status(404);
    throw new Error('Assignment not found');
  }
  if (req.user.role === 'teacher' && assignment.teacher.toString() !== req.user.teacher._id.toString()) {
    res.status(403);
    throw new Error('You can only edit your own assignments');
  }

  const { title, description, subject, classes, dueDate, attachment, status } = req.body;

  const nextSubject = subject || assignment.subject;
  const nextClasses = classes || assignment.classes;
  if (req.user.role === 'teacher' && (subject || classes)) {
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

  if (title) assignment.title = title;
  if (description !== undefined) assignment.description = description;
  if (subject) assignment.subject = subject;
  if (classes) assignment.classes = classes;
  if (dueDate) assignment.dueDate = dueDate;
  if (attachment) assignment.attachment = attachment;
  if (status) assignment.status = status;

  await assignment.save();
  res.json({ success: true, item: assignment });
});

// @route   DELETE /api/assignments/:id
const deleteAssignment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id);
  if (!assignment) {
    res.status(404);
    throw new Error('Assignment not found');
  }
  if (req.user.role === 'teacher' && assignment.teacher.toString() !== req.user.teacher._id.toString()) {
    res.status(403);
    throw new Error('You can only delete your own assignments');
  }
  await assignment.deleteOne();
  await Submission.deleteMany({ assignment: assignment._id });
  res.json({ success: true, message: 'Assignment deleted' });
});

// @desc    Submit (or resubmit, once) as the logged-in student. A student
//          may submit an assignment at most 2 times total (initial +
//          exactly one resubmission) - the 3rd attempt is rejected outright,
//          regardless of what the frontend's disabled/enabled button state
//          shows. Once the deadline has passed, the assignment is
//          considered closed and no submission (1st or 2nd) is accepted -
//          this is enforced here on the server, not just by hiding the
//          button.
// @route   POST /api/assignments/:id/submit
// @access  Private (student)
const submitAssignment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id);
  if (!assignment) {
    res.status(404);
    throw new Error('Assignment not found');
  }

  const studentClass = req.user.student.class.toString();
  if (!assignment.classes.map((c) => c.toString()).includes(studentClass)) {
    res.status(403);
    throw new Error('This assignment is not assigned to your class');
  }

  if (assignment.status === 'Closed' || new Date() > new Date(assignment.dueDate)) {
    res.status(400);
    throw new Error('The deadline for this assignment has passed - submissions are closed');
  }

  const existing = await Submission.findOne({ assignment: assignment._id, student: req.user.student._id });
  if (existing && existing.attemptCount >= 2) {
    res.status(400);
    throw new Error('You have already submitted this assignment the maximum of 2 times');
  }

  const submission = await Submission.findOneAndUpdate(
    { assignment: assignment._id, student: req.user.student._id },
    {
      fileUrl: req.body.fileUrl,
      submittedAt: new Date(),
      status: 'Submitted',
      $inc: { attemptCount: 1 },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  res.status(201).json({ success: true, item: submission });
});

// @desc    List submissions for one assignment (teacher grading view)
// @route   GET /api/assignments/:id/submissions
// @access  Private (teacher-owner, admin)
const getSubmissions = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id);
  if (!assignment) {
    res.status(404);
    throw new Error('Assignment not found');
  }
  if (req.user.role === 'teacher' && assignment.teacher.toString() !== req.user.teacher._id.toString()) {
    res.status(403);
    throw new Error('Not authorized');
  }
  const submissions = await Submission.find({ assignment: assignment._id }).populate('student');
  res.json({ success: true, items: submissions });
});

// @desc    Grade a submission
// @route   PUT /api/assignments/submissions/:submissionId/grade
// @access  Private (teacher-owner, admin)
const gradeSubmission = asyncHandler(async (req, res) => {
  const { grade, feedback } = req.body;
  const submission = await Submission.findById(req.params.submissionId).populate('assignment');
  if (!submission) {
    res.status(404);
    throw new Error('Submission not found');
  }
  if (
    req.user.role === 'teacher' &&
    submission.assignment.teacher.toString() !== req.user.teacher._id.toString()
  ) {
    res.status(403);
    throw new Error('Not authorized');
  }
  submission.grade = grade;
  submission.feedback = feedback;
  submission.status = 'Graded';
  await submission.save();
  res.json({ success: true, item: submission });
});

module.exports = {
  getAssignments,
  getAssignment,
  createAssignment,
  updateAssignment,
  deleteAssignment,
  submitAssignment,
  getSubmissions,
  gradeSubmission,
};
