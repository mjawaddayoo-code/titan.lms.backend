const Notification = require('../models/Notification');

// Best-effort, never throws - a notification failing to save should never
// break the registration/voucher/event request that triggered it.
async function notifyUser({ userId, type, title, message, link = null }) {
  if (!userId) return null;
  try {
    return await Notification.create({ user: userId, type, title, message, link });
  } catch (err) {
    console.error('[notify] Failed to create notification:', err.message);
    return null;
  }
}

async function notifyUsers(userIds, payload) {
  const ids = (userIds || []).filter(Boolean);
  return Promise.all(ids.map((userId) => notifyUser({ ...payload, userId })));
}

module.exports = { notifyUser, notifyUsers };
