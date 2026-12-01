const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const Student = require('../models/Student');
const generateToken = require('../utils/generateToken');

// @desc    Login for admin/teacher/receptionist (by email), student (by
//          duplicate auth system. The "email" field doubles as a generic
//          identifier: if it looks like an email address, we look up
//          User.email as before; if not (e.g. a bare code like "304" or
//          and resolve to the linked User account either way. This is what
//          lets a student without a real email address log in with just
// @route   POST /api/auth/login
// @access  Public
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    res.status(400);
    throw new Error('Email/Student ID and password are required');
  }

  const identifier = String(email).trim();
  const looksLikeEmail = /\S+@\S+\.\S+/.test(identifier);

  let user;
  if (looksLikeEmail) {
    user = await User.findOne({ email: identifier.toLowerCase() })
      .select('+password')
      .populate({ path: 'student', populate: [{ path: 'class' }, { path: 'course' }] })
      .populate('teacher');
  } else {
    const student = await Student.findOne({ studentId: identifier });
    if (student) {
      user = await User.findOne({ student: student._id })
        .select('+password')
        .populate({ path: 'student', populate: [{ path: 'class' }, { path: 'course' }] })
        .populate('teacher');
    }
  }

  if (!user || !(await user.matchPassword(password))) {
    res.status(401);
    throw new Error(looksLikeEmail ? 'Invalid email or password' : 'Invalid Student ID or password');
  }

  if (user.status !== 'Active') {
    res.status(403);
    throw new Error('This account has been deactivated. Contact the school admin.');
  }

  user.lastLogin = new Date();
  await user.save();

  res.json({
    success: true,
    token: generateToken(user._id, user.role),
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar,
      mustChangePassword: Boolean(user.mustChangePassword),
      student: user.student || undefined,
      teacher: user.teacher || undefined,
    },
  });
});

// @desc    Return the currently authenticated user's profile
// @route   GET /api/auth/me
// @access  Private
const getMe = asyncHandler(async (req, res) => {
  // Return the student's selected course and full batch schedule to the portal,
  // without changing req.user used by authorization/controller filters.
  const user = await User.findById(req.user._id)
    .populate({ path: 'student', populate: [{ path: 'class' }, { path: 'course' }] })
    .populate('teacher');
  res.json({ success: true, user });
});

// @desc    Change own password
// @route   PUT /api/auth/change-password
// @access  Private
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    res.status(400);
    throw new Error('Current and new password are required');
  }
  if (String(newPassword).length < 10 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword) || !/[^A-Za-z0-9]/.test(newPassword)) {
    res.status(400);
    throw new Error('New password must be at least 10 characters and include letters, numbers, and a symbol.');
  }

  const user = await User.findById(req.user._id).select('+password');

  if (!(await user.matchPassword(currentPassword))) {
    res.status(401);
    throw new Error('Current password is incorrect');
  }

  user.password = newPassword;
  user.mustChangePassword = false;
  await user.save();

  res.json({ success: true, message: 'Password updated successfully' });
});

// @desc    Logout (stateless JWT - client discards the token)
// @route   POST /api/auth/logout
// @access  Private
const logout = asyncHandler(async (req, res) => {
  res.json({ success: true, message: 'Logged out' });
});

module.exports = { login, getMe, changePassword, logout };
