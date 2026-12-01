const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const { sendAccountCreatedEmail } = require('../utils/email');
const { notifyUser } = require('../utils/notify');
const { generatePasswordFromName } = require('../utils/generatePassword');
const { paginate } = require('../utils/paginate');

// Receptionist accounts have no separate profile document (unlike
// role: 'receptionist' and a name/email/password, so this controller is
// deliberately simple: it manages that User document directly rather than
// inventing a new "Staff" model that would just duplicate fields already
// on User.

// @desc    List all receptionist accounts.
// @route   GET /api/staff
// @access  Private (admin)
const getStaff = asyncHandler(async (req, res) => {
  const filter = { role: 'receptionist' };
  const { page, limit, skip } = paginate(req);
  let query = User.find(filter).sort({ createdAt: -1 });
  if (limit) query = query.skip(skip).limit(limit);

  const [items, total] = await Promise.all([query, User.countDocuments(filter)]);
  res.json({ success: true, count: items.length, total, page, items });
});

// @desc    Create a new receptionist account. Sends a "your account has
//          been created" email with login details if SMTP is configured
//          and an email is provided - never blocks account creation if
//          the email fails or isn't configured.
// @route   POST /api/staff
// @access  Private (admin)
const createStaff = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email) {
    res.status(400);
    throw new Error('name and email are required');
  }

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    res.status(409);
    throw new Error('An account with this email already exists');
  }

  const finalPassword = password || generatePasswordFromName(name);

  const user = await User.create({
    name,
    email: email.toLowerCase(),
    password: finalPassword,
    role: 'receptionist',
  });

  const emailSent = await sendAccountCreatedEmail({
    name,
    email: user.email,
    password: finalPassword,
    roleLabel: 'Receptionist',
  });

  await notifyUser({
    userId: user._id,
    type: 'Registration',
    title: 'Welcome to Titan LMS',
    message: 'Your receptionist account has been created.',
    link: '/reception/dashboard',
  });

  res.status(201).json({
    success: true,
    item: user,
    credentials: { email: user.email, password: finalPassword },
    emailSent,
  });
});

// @desc    Update a receptionist account's name/email/status.
// @route   PUT /api/staff/:id
// @access  Private (admin)
const updateStaff = asyncHandler(async (req, res) => {
  const { name, email, status } = req.body;

  const user = await User.findOne({ _id: req.params.id, role: 'receptionist' });
  if (!user) {
    res.status(404);
    throw new Error('Receptionist account not found');
  }

  if (name) user.name = name;
  if (email) user.email = email.toLowerCase();
  if (status) user.status = status;

  await user.save();
  res.json({ success: true, item: user });
});

// @desc    Delete a receptionist account.
// @route   DELETE /api/staff/:id
// @access  Private (admin)
const deleteStaff = asyncHandler(async (req, res) => {
  const user = await User.findOneAndDelete({ _id: req.params.id, role: 'receptionist' });
  if (!user) {
    res.status(404);
    throw new Error('Receptionist account not found');
  }
  res.json({ success: true, message: 'Receptionist account deleted' });
});

module.exports = { getStaff, createStaff, updateStaff, deleteStaff };
