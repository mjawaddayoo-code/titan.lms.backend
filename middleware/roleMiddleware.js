const asyncHandler = require('express-async-handler');

/**
 * Restricts a route to one or more roles, e.g. authorize('admin', 'teacher').
 * Must run after `protect` so req.user is already populated.
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403);
      throw new Error(`Role '${req.user ? req.user.role : 'unknown'}' is not authorized for this action`);
    }
    next();
  };
};

/**
 * Enforces the mandatory rule: a teacher may only act on classes assigned
 * to them in the database (req.user.teacher.assignedClasses), never on
 * classes named in a query/body/URL param unless they actually own them.
 * Admins and receptionists (who are not scoped to any particular class)
 * bypass this check entirely. Expects the target class id to be
 * resolvable from req.params.classId, req.query.classId or req.body.classId
 * — pass a custom resolver for routes where the class id must be derived
 * (e.g. from a student's class) before this can run.
 *
 * If no class id can be resolved at all (e.g. a teacher hitting a "list my
 * stuff" endpoint with no ?classId= filter), the check is skipped here and
 * the controller itself is responsible for scoping the query to
 * req.user.teacher.assignedClasses. Use requireClassId: true for routes
 * where an explicit classId is mandatory.
 */
const authorizeTeacherClass = (resolveClassId = null, { requireClassId = false } = {}) => {
  return asyncHandler(async (req, res, next) => {
    if (req.user.role === 'admin' || req.user.role === 'receptionist') return next();

    if (req.user.role !== 'teacher' || !req.user.teacher) {
      res.status(403);
      throw new Error('Not authorized to access class data');
    }

    const classId = resolveClassId
      ? await resolveClassId(req)
      : req.params.classId || req.query.classId || req.body.classId;

    if (!classId) {
      if (requireClassId) {
        res.status(400);
        throw new Error('classId is required');
      }
      return next(); // let the controller scope the query to assignedClasses
    }

    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    if (!assigned.includes(classId.toString())) {
      res.status(403);
      throw new Error('You are not assigned to this class');
    }

    next();
  });
};

module.exports = { authorize, authorizeTeacherClass };
