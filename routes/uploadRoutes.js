const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');
const { upload, uploadDocument } = require('../middleware/uploadMiddleware');

router.use(protect);

// @route   POST /api/uploads/photo  (multipart field name: "photo")
// @desc    Student/teacher profile photo, or the logged-in user's own avatar
router.post('/photo', upload('photos').single('photo'), (req, res) => {
  if (!req.file) {
    res.status(400);
    throw new Error('No file uploaded');
  }
  res.json({ success: true, url: req.file.path });
});


// @route   POST /api/uploads/course-image (multipart field name: photo)
// @access  admin/receptionist - public course card image
router.post('/course-image', authorize('admin', 'receptionist'), upload('course-images').single('photo'), (req, res) => {
  if (!req.file) {
    res.status(400);
    throw new Error('No image uploaded');
  }
  res.json({ success: true, url: req.file.path });
});

// @route   POST /api/uploads/logo  (multipart field name: "logo")
// @access  admin only - school branding asset
router.post('/logo', authorize('admin'), upload('logos').single('logo'), (req, res) => {
  if (!req.file) {
    res.status(400);
    throw new Error('No file uploaded');
  }
  res.json({ success: true, url: req.file.path });
});

// @route   POST /api/uploads/attachment  (multipart field name: "attachment")
// @desc    Assignment attachments / fee receipts - any document type
router.post('/attachment', uploadDocument('attachments').single('attachment'), (req, res) => {
  if (!req.file) {
    res.status(400);
    throw new Error('No file uploaded');
  }
  res.json({ success: true, url: req.file.path });
});

module.exports = router;
