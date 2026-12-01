const express = require('express');
const router = express.Router();
const { getMyNotifications, getAllNotifications, markRead, markAllRead } = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);

router.get('/all', authorize('admin'), getAllNotifications); // admin history view - GET /api/notifications/all
router.get('/', getMyNotifications);
router.put('/read-all', markAllRead);
router.put('/:id/read', markRead);

module.exports = router;
