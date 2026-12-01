const asyncHandler = require('express-async-handler');
const { computeFinanceForDate, toDateStr } = require('../utils/financeStats');

// SECURITY: this entire controller is mounted behind authorize('admin')
// only (see routes/financeRoutes.js) - reception has no route path that
// reaches it, so even a hand-crafted request to these URLs gets a 403
// before this code ever runs. Reception's own restricted view lives in
// controllers/receptionController.js instead, which independently builds
// a response that never includes totalDue/remaining/studentsPending -
// not just hides them, they are never even placed in the JSON.

// @desc    Today's full finance summary.
// @route   GET /api/finance/today
// @access  Private (admin)
const getTodayFinance = asyncHandler(async (req, res) => {
  const summary = await computeFinanceForDate();
  res.json({ success: true, ...summary });
});

// @desc    Finance summary for one specific date.
// @route   GET /api/finance/history/:date   (date = YYYY-MM-DD)
// @access  Private (admin)
const getFinanceForDate = asyncHandler(async (req, res) => {
  const summary = await computeFinanceForDate(req.params.date);
  res.json({ success: true, ...summary });
});

// @desc    Finance history across a range of days (most recent first).
// @route   GET /api/finance/history?days=14  OR  ?from=YYYY-MM-DD&to=YYYY-MM-DD
// @access  Private (admin)
const getFinanceHistory = asyncHandler(async (req, res) => {
  let dates = [];

  if (req.query.from && req.query.to) {
    const from = new Date(req.query.from);
    const to = new Date(req.query.to);
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
      dates.push(toDateStr(d));
    }
  } else {
    const days = Math.min(Number(req.query.days) || 14, 90); // hard cap to keep this cheap
    const today = new Date();
    for (let i = 0; i < days; i += 1) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      dates.push(toDateStr(d));
    }
  }

  const items = await Promise.all(dates.map((d) => computeFinanceForDate(d)));
  // Most recent first, and skip days with genuinely nothing to show so the
  // history table isn't padded with 90 empty rows by default.
  const nonEmpty = items.filter((it) => it.totalDue > 0 || it.totalReceived > 0);
  res.json({ success: true, items: nonEmpty.sort((a, b) => (a.date < b.date ? 1 : -1)) });
});

module.exports = { getTodayFinance, getFinanceForDate, getFinanceHistory };
