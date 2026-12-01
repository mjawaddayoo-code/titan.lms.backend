const asyncHandler = require('express-async-handler');
const ContactInquiry = require('../models/ContactInquiry');
const { notifyUsers } = require('../utils/notify');
const User = require('../models/User');

const createInquiry = asyncHandler(async (req, res) => {
  const { name, email, phone, subject, message } = req.body || {};
  if (!name?.trim() || !email?.trim() || !message?.trim()) { res.status(400); throw new Error('Name, email and message are required.'); }
  const item = await ContactInquiry.create({ name: name.trim(), email: email.trim().toLowerCase(), phone: String(phone || '').trim(), subject: String(subject || 'General question').trim(), message: message.trim() });
  try { const admins = await User.find({ role: 'admin', status: 'Active' }).select('_id'); await notifyUsers(admins.map(a => a._id), { type: 'Message', title: 'New public website message', message: `${item.name}: ${item.subject}`, link: '/admin/messages' }); } catch (e) { console.error('Inquiry notification failed:', e.message); }
  res.status(201).json({ success: true, message: 'Your message has been sent to Titan Training Center.', item: { _id: item._id } });
});
const listInquiries = asyncHandler(async (_req, res) => { const items = await ContactInquiry.find({}).sort({ createdAt: -1 }).limit(500); res.json({ success: true, items }); });
const updateInquiry = asyncHandler(async (req, res) => { const item = await ContactInquiry.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true, runValidators: true }); if (!item) { res.status(404); throw new Error('Message not found'); } res.json({ success: true, item }); });
const deleteInquiry = asyncHandler(async (req, res) => { const item = await ContactInquiry.findByIdAndDelete(req.params.id); if (!item) { res.status(404); throw new Error('Message not found'); } res.json({ success: true }); });
module.exports = { createInquiry, listInquiries, updateInquiry, deleteInquiry };
