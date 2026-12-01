const express = require('express');
const router = express.Router();
const {
  getStudentIdCard,
  getTeacherIdCard,
  regenerateStudentQr,
  regenerateTeacherQr,
  listIdCards,
} = require('../controllers/idCardController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);

router.get('/', authorize('admin', 'receptionist'), listIdCards);
router.get('/student/:studentId', authorize('admin', 'teacher', 'student', 'receptionist'), getStudentIdCard);
router.get('/teacher/:teacherId', authorize('admin', 'teacher', 'receptionist'), getTeacherIdCard);
router.post('/student/:studentId/regenerate', authorize('admin', 'receptionist'), regenerateStudentQr);
router.post('/teacher/:teacherId/regenerate', authorize('admin', 'receptionist'), regenerateTeacherQr);

module.exports = router;
