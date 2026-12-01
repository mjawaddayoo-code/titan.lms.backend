const express = require('express');
const router = express.Router();
const {
  getAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
} = require('../controllers/announcementController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);

router.get('/', authorize('admin', 'teacher', 'student', 'receptionist'), getAnnouncements);
router.post('/', authorize('admin', 'teacher', 'receptionist'), createAnnouncement);
router.put('/:id', authorize('admin', 'teacher'), updateAnnouncement);
router.delete('/:id', authorize('admin', 'teacher'), deleteAnnouncement);

module.exports = router;
