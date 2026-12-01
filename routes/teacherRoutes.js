const express = require('express');
const router = express.Router();
const {
  getTeachers,
  getTeacher,
  createTeacher,
  updateTeacher,
  deleteTeacher,
  getMyClasses,
  getMyStudents,
  resetTeacherPassword,
  updateMyPhoto,
} = require('../controllers/teacherController');
const { protect } = require('../middleware/authMiddleware');
const { authorize, authorizeTeacherClass } = require('../middleware/roleMiddleware');

router.use(protect);

// Self-service endpoints for the logged-in teacher - must be declared
// before /:id so "me" is never parsed as an ObjectId.
router.put('/me/photo', authorize('teacher'), updateMyPhoto);
router.get('/me/classes', authorize('teacher'), getMyClasses);
router.get(
  '/me/students',
  authorize('teacher'),
  authorizeTeacherClass((req) => req.query.classId || null),
  getMyStudents
);

router.get('/', authorize('admin', 'receptionist'), getTeachers);
router.get('/:id', authorize('admin', 'teacher', 'receptionist'), getTeacher);
router.post('/', authorize('admin'), createTeacher);
router.put('/:id', authorize('admin'), updateTeacher);
router.delete('/:id', authorize('admin'), deleteTeacher);
router.post('/:id/reset-password', authorize('admin'), resetTeacherPassword);

module.exports = router;
