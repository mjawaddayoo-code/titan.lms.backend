const Counter = require('../models/Counter');

// Atomically returns the next integer in the named sequence, starting at 1.
// Safe under concurrent calls: MongoDB executes findOneAndUpdate as a single
// atomic operation server-side, so two requests racing for the same key can
// never receive the same number.
async function getNextSequence(key) {
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return counter.seq;
}

module.exports = { getNextSequence };
