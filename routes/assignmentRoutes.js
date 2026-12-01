const express = require('express');
const router = express.Router();
const {
  getAssignments,
  getAssignment,
  createAssignment,
  updateAssignment,
  deleteAssignment,
  submitAssignment,
  getSubmissions,
  gradeSubmission,
} = require('../controllers/assignmentController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);

router.get('/', authorize('admin', 'teacher', 'student'), getAssignments);
router.get('/:id', authorize('admin', 'teacher', 'student'), getAssignment);
router.post('/', authorize('admin', 'teacher'), createAssignment);
router.put('/:id', authorize('admin', 'teacher'), updateAssignment);
router.delete('/:id', authorize('admin', 'teacher'), deleteAssignment);

router.post('/:id/submit', authorize('student'), submitAssignment);
router.get('/:id/submissions', authorize('admin', 'teacher'), getSubmissions);
router.put('/submissions/:submissionId/grade', authorize('admin', 'teacher'), gradeSubmission);

module.exports = router;
