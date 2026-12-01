const express = require('express');
const router = express.Router();
const {
  getSalaries,
  getMySalary,
  generateForMonth,
  createSalary,
  markSalaryPaid,
  markSalaryUnpaid,
  deleteSalary,
} = require('../controllers/salaryController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);

// Teacher self-service: their own salary/payroll history. Declared before
// the router-wide admin-only gate below.
router.get('/me', authorize('teacher'), getMySalary);

router.use(authorize('admin')); // payroll is admin-only from here down, no exceptions

router.get('/', getSalaries);
router.post('/', createSalary);
router.post('/generate', generateForMonth); // one-click: create this month's rows for every teacher
router.put('/:id/pay', markSalaryPaid);
router.put('/:id/unpay', markSalaryUnpaid);
router.delete('/:id', deleteSalary);

module.exports = router;
