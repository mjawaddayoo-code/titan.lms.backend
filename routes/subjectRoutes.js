const express = require('express');
const router = express.Router();
const { getAll, getOne, create, update, remove } = require('../controllers/subjectController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);

router.get('/', authorize('admin', 'teacher', 'student'), getAll);
router.get('/:id', authorize('admin', 'teacher', 'student'), getOne);
router.post('/', authorize('admin'), create);
router.put('/:id', authorize('admin'), update);
router.delete('/:id', authorize('admin'), remove);

module.exports = router;
