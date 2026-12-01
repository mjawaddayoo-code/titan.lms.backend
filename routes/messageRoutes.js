const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');
const ContactInquiry = require('../models/ContactInquiry');
const asyncHandler = require('express-async-handler');
router.use(protect, authorize('admin'));
router.get('/threads', asyncHandler(async (_req, res) => { const items = await ContactInquiry.find({}).sort({ createdAt: -1 }); res.json({ success: true, items }); }));
module.exports = router;
