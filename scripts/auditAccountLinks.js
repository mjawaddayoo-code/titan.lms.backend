/**
 * Diagnostic script: finds User accounts that will 403 on every request
 * because middleware/authMiddleware.js's `protect` requires role='teacher'
 * users to have a valid linked Teacher doc (same for student). This
 * happens when the linked profile doc was deleted directly in the database
 * instead of through DELETE /api/teachers/:id (which cleans up both sides -
 * see controllers/teacherController.js:deleteTeacher), or after any manual
 * data edit that touched the `teacher`/`student`/`parent` ref without
 * updating the other side.
 *
 * Read-only by default - it only reports, it does not delete or fix
 * anything, since the right fix (re-link vs deactivate vs recreate the
 * profile) depends on context this script doesn't have.
 *
 * Usage:
 *   node backend/scripts/auditAccountLinks.js
 * (needs the same MONGO_URI env var as the main server - loads backend/.env)
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const User = require('../models/User');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');

const PROFILE_MODEL = { teacher: Teacher, student: Student };

async function run() {
  await mongoose.connect(process.env.MONGO_URI);

  const problems = [];

  for (const role of Object.keys(PROFILE_MODEL)) {
    const Model = PROFILE_MODEL[role];
    const users = await User.find({ role });
    for (const user of users) {
      const refId = user[role];
      if (!refId) {
        problems.push({ userId: user._id.toString(), name: user.name, email: user.email, role, issue: `no ${role} ref set on the User doc at all` });
        continue;
      }
      const exists = await Model.exists({ _id: refId });
      if (!exists) {
        problems.push({ userId: user._id.toString(), name: user.name, email: user.email, role, issue: `${role} ref (${refId}) points to a ${role} doc that no longer exists` });
      }
    }
  }

  // Also flag any User whose role isn't one of the five the schema enum
  // allows - shouldn't be possible via User.create(), but a raw
  // updateOne/updateMany that skips schema validators could still set one.
  const allUsers = await User.find({}, 'role name email');
  const validRoles = ['admin', 'teacher', 'student', 'receptionist'];
  for (const user of allUsers) {
    if (!validRoles.includes(user.role)) {
      problems.push({ userId: user._id.toString(), name: user.name, email: user.email, role: user.role, issue: 'role is not a recognized value' });
    }
  }

  if (problems.length === 0) {
    console.log('No broken account links found.');
  } else {
    console.log(`Found ${problems.length} account(s) that will 403 on every request:\n`);
    problems.forEach((p) => {
      console.log(`- ${p.name} <${p.email}> [${p.role}] (User ${p.userId}): ${p.issue}`);
    });
    console.log('\nTo fix a "no ref / points to a deleted doc" account: either re-create their');
    console.log('profile doc and set user.<role> to its _id, or delete the User account and');
    console.log('re-register them through the normal admin form so both sides get created');
    console.log('and linked together correctly.');
  }

  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Audit failed:', err.message);
  process.exit(1);
});
