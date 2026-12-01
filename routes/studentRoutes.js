const express = require('express');
const router = express.Router();
const {
  getStudents,
  getStudent,
  createStudent,
  updateStudent,
  deleteStudent,
  resetStudentPassword,
  updateMyPhoto,
} = require('../controllers/studentController');
const { protect } = require('../middleware/authMiddleware');
const { authorize, authorizeTeacherClass } = require('../middleware/roleMiddleware');

router.use(protect);

// Self-service: the logged-in student's own profile picture. Declared
// before '/:id' so 'me' is never parsed as an ObjectId.
router.put('/me/photo', authorize('student'), updateMyPhoto);

// Admin sees everything; a teacher passing ?classId= must own that class.
router.get('/', authorize('admin', 'teacher', 'receptionist'), authorizeTeacherClass((req) => req.query.classId || null), getStudents);
router.get('/:id', authorize('admin', 'teacher', 'student', 'receptionist'), getStudent);
router.post('/', authorize('admin', 'receptionist'), createStudent);
router.put('/:id', authorize('admin', 'receptionist'), updateStudent);
router.delete('/:id', authorize('admin'), deleteStudent);
router.post('/:id/reset-password', authorize('admin', 'receptionist'), resetStudentPassword);

module.exports = router;
