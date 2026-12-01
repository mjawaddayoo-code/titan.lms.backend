const express = require('express');
const router = express.Router();
const { getVouchers, getVoucher, createVoucher, bulkGenerateForClass, quickGenerateVoucher, updateVoucher, markPaid, deleteVoucher } = require('../controllers/voucherController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

router.use(protect);
router.use(authorize('admin', 'receptionist')); // fee vouchers: admin + front-desk reception

router.get('/', getVouchers);
router.get('/:id', getVoucher);
router.post('/', createVoucher);
router.post('/bulk-class', bulkGenerateForClass); // one-click: generate this voucher for every active student in a class
router.post('/quick/:studentId', quickGenerateVoucher); // one-click: generate this student's voucher from their configured fee
router.put('/:id', updateVoucher);
router.put('/:id/pay', markPaid);
router.delete('/:id', deleteVoucher);

module.exports = router;
