const express = require('express');
const router = express.Router();
const { getResults, createResult, updateResult, deleteResult, getMarksheet, getPublicResultByRoll, getEntryTestApplicants, publishEntryTestResult, importResultsFile } = require('../controllers/resultController');
const { protect } = require('../middleware/authMiddleware');
const multer = require('multer');
const resultFileUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const { authorize } = require('../middleware/roleMiddleware');

// Public lookup must be declared before authentication middleware.
router.get('/public/:rollNumber', getPublicResultByRoll);
router.use(protect);
router.get('/entry-test-applicants', authorize('admin'), getEntryTestApplicants);
router.post('/entry-test-applicants/:id/publish', authorize('admin'), publishEntryTestResult);

router.get('/', authorize('admin', 'teacher', 'student'), getResults);
router.get('/marksheet', authorize('admin', 'teacher', 'student'), getMarksheet);
router.post('/import', authorize('admin'), resultFileUpload.single('file'), importResultsFile);
router.post('/', authorize('admin', 'teacher'), createResult);
router.put('/:id', authorize('admin', 'teacher'), updateResult);
router.delete('/:id', authorize('admin'), deleteResult);

module.exports = router;
