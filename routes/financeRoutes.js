const express = require('express');
const router = express.Router();
const { getTodayFinance, getFinanceForDate, getFinanceHistory } = require('../controllers/financeController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);
router.use(authorize('admin')); // full financial data - admin only, no exceptions

router.get('/today', getTodayFinance);
router.get('/history', getFinanceHistory);
router.get('/history/:date', getFinanceForDate);

module.exports = router;
