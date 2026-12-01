const express = require('express');
const router = express.Router();
const { getAll, getOne, create, update, remove, getMyCourses, createCourse, updateCourse } = require('../controllers/courseController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);

router.get('/mine', authorize('teacher', 'student'), getMyCourses);
router.get('/', authorize('admin', 'receptionist'), getAll);
router.get('/:id', authorize('admin', 'teacher', 'student'), getOne);
router.post('/', authorize('admin', 'receptionist', 'teacher'), createCourse);
router.put('/:id', authorize('admin', 'receptionist', 'teacher'), updateCourse);
router.delete('/:id', authorize('admin'), remove);

module.exports = router;
