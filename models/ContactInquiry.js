const mongoose = require('mongoose');
const contactInquirySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
  phone: { type: String, trim: true, maxlength: 40, default: '' },
  subject: { type: String, trim: true, maxlength: 160, default: 'General question' },
  message: { type: String, required: true, trim: true, maxlength: 3000 },
  status: { type: String, enum: ['New', 'Read', 'Replied'], default: 'New' },
}, { timestamps: true });
module.exports = mongoose.model('ContactInquiry', contactInquirySchema);
