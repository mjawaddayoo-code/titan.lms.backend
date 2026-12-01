const Subject = require('../models/Subject');

/**
 * The precise "Teacher -> assigned class -> assigned subject" ownership
 * check used everywhere a teacher creates something scoped to one
 * class+subject pair (assignments, exams, results). Teacher.assignedClasses
 * alone only proves the teacher can access a class in general - it does NOT
 * prove they are the teacher of a specific subject in that class. The
 * Subject document (teacher + classes[]) is the actual source of truth for
 * that pairing (see Subjects admin screen: "Teacher A teaches Mathematics
 * in Class 5"), so this checks against Subject, not assignedClasses.
 *
 * Throws a 403 Error (with .status set, so asyncHandler's error middleware
 * renders the right status code) if the teacher does not teach that exact
 * subject in that exact class. Admins bypass this entirely - call sites
 * should only invoke this when req.user.role === 'teacher'.
 */
const assertTeacherOwnsSubjectInClass = async (teacherId, subjectId, classId) => {
  const owns = await Subject.exists({ _id: subjectId, teacher: teacherId, classes: classId });
  if (!owns) {
    const err = new Error('You are not the assigned teacher for this subject in this class');
    err.status = 403;
    throw err;
  }
};

module.exports = { assertTeacherOwnsSubjectInClass };
