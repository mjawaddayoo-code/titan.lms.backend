const express = require('express');
const router = express.Router();
const {
  markAttendance,
  scanAndMark,
  lookupPerson,
  getAttendanceHistory,
  getStudentAttendance,
} = require('../controllers/attendanceController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);

// Attendance can only be TAKEN (marked/edited) by Receptionist or Admin.
// Teacher is intentionally NOT in this list - a teacher may VIEW
// attendance for their assigned classes/students but can never mark, edit,
// or delete it (see GET routes below, which do include 'teacher', but
// read-only).
router.post('/mark', authorize('admin', 'receptionist'), markAttendance);

// Same rule for QR scanning - scanning is a marking action.
router.post('/scan', authorize('admin', 'receptionist'), scanAndMark);

// Read-only "who is this" step used by the QR Attendance scanner UI before
// a mark is confirmed - same qrToken/kind+code resolution as /scan.
// Restricted to the same roles that can actually mark, since this exists
// purely to feed the marking flow.
router.get('/lookup', authorize('admin', 'receptionist'), lookupPerson);

router.get('/', authorize('admin', 'teacher', 'receptionist'), getAttendanceHistory);
router.get('/student/:studentId', authorize('admin', 'teacher', 'student'), getStudentAttendance);

module.exports = router;
