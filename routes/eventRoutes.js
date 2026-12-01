const express = require('express');
const router = express.Router();
const { getEvents, createEvent, updateEvent, deleteEvent } = require('../controllers/eventController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);

router.get('/', getEvents); // every role - filtered by audience inside the controller
router.post('/', authorize('admin', 'receptionist'), createEvent);
router.put('/:id', authorize('admin', 'receptionist'), updateEvent);
router.delete('/:id', authorize('admin', 'receptionist'), deleteEvent);

module.exports = router;
