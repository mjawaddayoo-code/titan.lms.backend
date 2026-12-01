const express = require('express');
const router = express.Router();
const { getDashboardStats, getReport } = require('../controllers/reportController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);

router.get('/dashboard', authorize('admin'), getDashboardStats);
router.get('/', authorize('admin', 'teacher'), getReport);

module.exports = router;
