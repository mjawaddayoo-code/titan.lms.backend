const express = require('express');
const router = express.Router();
const { getExams, getExam, createExam, updateExam, deleteExam } = require('../controllers/examController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);

router.get('/', authorize('admin', 'teacher', 'student'), getExams);
router.get('/:id', authorize('admin', 'teacher', 'student'), getExam);
router.post('/', authorize('admin', 'teacher'), createExam);
router.put('/:id', authorize('admin', 'teacher'), updateExam);
router.delete('/:id', authorize('admin', 'teacher'), deleteExam);

module.exports = router;
