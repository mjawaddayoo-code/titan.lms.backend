const express = require('express');
const router = express.Router();
const { getSchool, updateSchool, getStats } = require('../controllers/schoolController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.get('/', getSchool); // public - landing page & login screen render before auth
router.get('/stats', getStats); // public - live counters on the landing page
router.put('/', protect, authorize('admin'), updateSchool);

module.exports = router;
