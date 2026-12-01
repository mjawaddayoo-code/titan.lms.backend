const asyncHandler = require('express-async-handler');
const Notification = require('../models/Notification');

// @desc    List the logged-in user's notifications, most recent first.
// @route   GET /api/notifications?unreadOnly=true
// @access  Private (all roles)
const getMyNotifications = asyncHandler(async (req, res) => {
  const filter = { user: req.user._id };
  if (req.query.unreadOnly === 'true') filter.read = false;

  const items = await Notification.find(filter).sort({ createdAt: -1 }).limit(50);
  const unreadCount = await Notification.countDocuments({ user: req.user._id, read: false });
  res.json({ success: true, items, unreadCount });
});

// @desc    Mark one notification as read
// @route   PUT /api/notifications/:id/read
// @access  Private (owner only)
const markRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOne({ _id: req.params.id, user: req.user._id });
  if (!notification) {
    res.status(404);
    throw new Error('Notification not found');
  }
  notification.read = true;
  await notification.save();
  res.json({ success: true, item: notification });
});

// @desc    Mark every notification as read for the logged-in user
// @route   PUT /api/notifications/read-all
// @access  Private
const markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
  res.json({ success: true });
});

// @desc    System-wide notification history (every notification sent to
//          every user), for the admin's audit/history view. This reuses
//          the same Notification model/collection created by
//          utils/notify.js everywhere else in the app - no separate
//          "notification log" was built.
// @route   GET /api/notifications/all?type=&limit=100
// @access  Private (admin)
const getAllNotifications = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.type) filter.type = req.query.type;

  const limit = Math.min(Number(req.query.limit) || 100, 300);
  const items = await Notification.find(filter)
    .populate('user', 'name email role')
    .sort({ createdAt: -1 })
    .limit(limit);
  res.json({ success: true, items });
});

module.exports = { getMyNotifications, getAllNotifications, markRead, markAllRead };
