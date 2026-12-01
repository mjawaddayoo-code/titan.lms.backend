const express = require('express');
const router = express.Router();
const { getDashboard, getTodayPayments, searchDirectory } = require('../controllers/receptionController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);
router.use(authorize('admin', 'receptionist'));

router.get('/dashboard', getDashboard);
router.get('/payments/today', getTodayPayments);
router.get('/search', searchDirectory);

module.exports = router;
