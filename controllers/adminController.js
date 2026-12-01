const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const { sendAccountCreatedEmail } = require('../utils/email');
const { notifyUser } = require('../utils/notify');
const { generatePasswordFromName } = require('../utils/generatePassword');

// Admin accounts have no separate profile document (same pattern as
// staffController.js for receptionists) - an admin is just a User with
// role: 'admin'. Only an already-authenticated Admin can reach any handler
// here (see routes/adminRoutes.js: protect + authorize('admin') at the
// never call these endpoints, no matter what the frontend hides.

// @desc    List all admin accounts.
// @route   GET /api/admins
// @access  Private (admin)
const getAdmins = asyncHandler(async (req, res) => {
  const items = await User.find({ role: 'admin' }).sort({ createdAt: -1 });
  res.json({ success: true, items });
});

// @desc    Create a new Admin account. The new Admin gets the exact same
//          'admin' role/permissions as every other admin - there is no
//          "super admin" tier in this system. Password is auto-generated
//          unless the creating admin supplies one, hashed via the User
//          model's pre-save hook (never stored/returned in plaintext after
//          this response).
// @route   POST /api/admins
// @access  Private (admin)
const createAdmin = asyncHandler(async (req, res) => {
  const { name, email, phone, password } = req.body;

  if (!name || !email) {
    res.status(400);
    throw new Error('name and email are required');
  }

  const existing = await User.findOne({ email: email.trim().toLowerCase() });
  if (existing) {
    res.status(409);
    throw new Error('An account with this email already exists');
  }

  const finalPassword = password || generatePasswordFromName(name);

  const user = await User.create({
    name,
    email: email.trim().toLowerCase(),
    phone,
    password: finalPassword,
    role: 'admin',
  });

  const emailSent = await sendAccountCreatedEmail({
    name,
    email: user.email,
    password: finalPassword,
    roleLabel: 'Admin',
  });

  await notifyUser({
    userId: user._id,
    type: 'Registration',
    title: 'Welcome to Titan LMS',
    message: 'Your admin account has been created.',
    link: '/admin/dashboard',
  });

  res.status(201).json({
    success: true,
    item: user,
    credentials: { email: user.email, password: finalPassword },
    emailSent,
  });
});

// @desc    Update an admin account's name/email/phone/status. An admin can
//          never demote/deactivate their OWN account through this endpoint
//          (guarded below) so the school can never be left with zero
//          active admins by mistake.
// @route   PUT /api/admins/:id
// @access  Private (admin)
const updateAdmin = asyncHandler(async (req, res) => {
  const { name, email, phone, status } = req.body;

  const user = await User.findOne({ _id: req.params.id, role: 'admin' });
  if (!user) {
    res.status(404);
    throw new Error('Admin account not found');
  }

  if (status && status !== 'Active' && user._id.toString() === req.user._id.toString()) {
    res.status(400);
    throw new Error('You cannot deactivate your own account');
  }

  if (name) user.name = name;
  if (email) user.email = email.trim().toLowerCase();
  if (phone !== undefined) user.phone = phone;
  if (status) user.status = status;

  await user.save();
  res.json({ success: true, item: user });
});

// @desc    Delete an admin account. An admin can never delete their own
//          account, and the last remaining admin can never be deleted -
//          both would lock the school out of the admin panel entirely.
// @route   DELETE /api/admins/:id
// @access  Private (admin)
const deleteAdmin = asyncHandler(async (req, res) => {
  if (req.params.id === req.user._id.toString()) {
    res.status(400);
    throw new Error('You cannot delete your own account');
  }

  const adminCount = await User.countDocuments({ role: 'admin' });
  if (adminCount <= 1) {
    res.status(400);
    throw new Error('Cannot delete the last remaining admin account');
  }

  const user = await User.findOneAndDelete({ _id: req.params.id, role: 'admin' });
  if (!user) {
    res.status(404);
    throw new Error('Admin account not found');
  }
  res.json({ success: true, message: 'Admin account deleted' });
});

module.exports = { getAdmins, createAdmin, updateAdmin, deleteAdmin };
