const asyncHandler = require('express-async-handler');
const Quiz = require('../models/Quiz');

const POPULATE = [{ path: 'subject' }, { path: 'classes' }, { path: 'teacher' }];

// Strips correct answers before sending a quiz to a student who hasn't
// completed it yet, so answers can never be read from the network tab.
const sanitizeForStudent = (quiz) => {
  const obj = quiz.toObject ? quiz.toObject() : quiz;
  return {
    ...obj,
    questions: obj.questions.map(({ text, options, marks }) => ({ text, options, marks })),
  };
};

const getQuizzes = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'teacher') {
    filter.teacher = req.user.teacher._id;
  } else if (req.user.role === 'student') {
    filter.classes = req.user.student.class;
  } else if (req.query.classId) {
    filter.classes = req.query.classId;
  }

  const quizzes = await Quiz.find(filter).populate(POPULATE).sort({ date: 1 });
  const items = req.user.role === 'student' ? quizzes.map(sanitizeForStudent) : quizzes;
  res.json({ success: true, items });
});

const getQuiz = asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.params.id).populate(POPULATE);
  if (!quiz) {
    res.status(404);
    throw new Error('Quiz not found');
  }
  const item = req.user.role === 'student' ? sanitizeForStudent(quiz) : quiz;
  res.json({ success: true, item });
});

const createQuiz = asyncHandler(async (req, res) => {
  const { title, subject, classes, questions, duration, date } = req.body;
  if (!title || !subject || !classes || !classes.length || !questions || !duration || !date) {
    res.status(400);
    throw new Error('title, subject, classes, questions, duration and date are required');
  }
  if (req.user.role === 'teacher') {
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    const unauthorized = classes.filter((c) => !assigned.includes(c.toString()));
    if (unauthorized.length) {
      res.status(403);
      throw new Error('You can only create quizzes for your assigned classes');
    }
  }
  const quiz = await Quiz.create({
    title,
    subject,
    classes,
    questions,
    duration,
    date,
    teacher: req.user.role === 'teacher' ? req.user.teacher._id : req.body.teacher,
  });
  res.status(201).json({ success: true, item: quiz });
});

const updateQuiz = asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.params.id);
  if (!quiz) {
    res.status(404);
    throw new Error('Quiz not found');
  }
  if (req.user.role === 'teacher' && quiz.teacher.toString() !== req.user.teacher._id.toString()) {
    res.status(403);
    throw new Error('You can only edit your own quizzes');
  }
  Object.assign(quiz, req.body);
  await quiz.save();
  res.json({ success: true, item: quiz });
});

const deleteQuiz = asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.params.id);
  if (!quiz) {
    res.status(404);
    throw new Error('Quiz not found');
  }
  if (req.user.role === 'teacher' && quiz.teacher.toString() !== req.user.teacher._id.toString()) {
    res.status(403);
    throw new Error('You can only delete your own quizzes');
  }
  await quiz.deleteOne();
  res.json({ success: true, message: 'Quiz deleted' });
});

// @desc    Student submits answers; graded server-side against the stored
//          correctOptionIndex so answers never need to be trusted from the client.
// @route   POST /api/quizzes/:id/attempt
// @access  Private (student)
const attemptQuiz = asyncHandler(async (req, res) => {
  const { answers } = req.body; // array of selected option indices, same order as questions
  const quiz = await Quiz.findById(req.params.id);
  if (!quiz) {
    res.status(404);
    throw new Error('Quiz not found');
  }
  const studentClass = req.user.student.class.toString();
  if (!quiz.classes.map((c) => c.toString()).includes(studentClass)) {
    res.status(403);
    throw new Error('This quiz is not assigned to your class');
  }

  let score = 0;
  let total = 0;
  quiz.questions.forEach((q, i) => {
    total += q.marks;
    if (answers[i] === q.correctOptionIndex) score += q.marks;
  });

  res.json({ success: true, score, total });
});

module.exports = { getQuizzes, getQuiz, createQuiz, updateQuiz, deleteQuiz, attemptQuiz };
