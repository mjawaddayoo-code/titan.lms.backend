const jwt = require('jsonwebtoken');
const asyncHandler = require('express-async-handler');
const User = require('../models/User');

/**
 * Verifies the Bearer token and loads the CURRENT user record from the
 * database (never trusts stale claims embedded in the token). Populates
 * the linked Student/Teacher profile so downstream authorization checks
 * (e.g. teacher class ownership) have the source-of-truth data available
 * on req.user without an extra query in every controller.
 */
const protect = asyncHandler(async (req, res, next) => {
  let token;
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  }

  if (!token) {
    res.status(401);
    throw new Error('Not authorized, no token provided');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    res.status(401);
    throw new Error('Not authorized, token invalid or expired');
  }

  const user = await User.findById(decoded.id).populate('student').populate('teacher');

  if (!user) {
    res.status(401);
    throw new Error('Not authorized, user no longer exists');
  }

  if (user.status !== 'Active') {
    res.status(403);
    throw new Error('This account has been deactivated');
  }

    // still exists (ref set and not pointing at a deleted doc). Without this
  // guard, every route downstream reads req.user.teacher / req.user.student /
    if (user.role === 'teacher' && !user.teacher) {
    res.status(403);
    throw new Error('Your teacher profile is not linked to any account. Contact the admin.');
  }
  if (user.role === 'student' && !user.student) {
    res.status(403);
    throw new Error('Your student profile is not linked to any account. Contact the admin.');
  }

  req.user = user;
  next();
});

module.exports = { protect };
