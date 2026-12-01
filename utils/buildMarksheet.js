const Result = require('../models/Result');
const Student = require('../models/Student');

// Simple, transparent grading bands - easy for the school to tune later
// without touching how the marksheet itself is assembled.
const gradeFor = (pct) => {
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 60) return 'C';
  if (pct >= 50) return 'D';
  if (pct >= 40) return 'E';
  return 'F';
};

// Builds one student's real school marksheet: every subject result for a
// given term (and optionally academic session) aggregated into total
// marks, obtained marks, percentage, an overall grade, and a Pass/Fail
// status. Shared by resultController.getMarksheet (admin/teacher/student)
// and parentController.getChildMarksheet (parent) so both surfaces render
// an identical document from one source of truth.
const buildMarksheet = async ({ studentId, term, session }) => {
  const student = await Student.findById(studentId).populate('class');
  if (!student) {
    const err = new Error('Student not found');
    err.status = 404;
    throw err;
  }

  const filter = { student: studentId };
  if (term) filter.term = term;
  if (session) filter.session = session;

  const subjectResults = await Result.find(filter).populate('subject exam').sort({ 'subject.name': 1 });

  if (!subjectResults.length) {
    return {
      student: { name: student.name, studentId: student.studentId, roll: student.roll, class: student.class, session: student.session },
      term: term || 'Final Term',
      subjects: [],
      totalMarks: 0,
      obtainedMarks: 0,
      percentage: 0,
      grade: '-',
      status: '-',
      studentDoc: student,
    };
  }

  const totalMarks = subjectResults.reduce((sum, r) => sum + r.total, 0);
  const obtainedMarks = subjectResults.reduce((sum, r) => sum + r.obtained, 0);
  const percentage = totalMarks ? Math.round((obtainedMarks / totalMarks) * 1000) / 10 : 0;
  const overallGrade = gradeFor(percentage);
  // Fails the whole term if the overall percentage is below the pass mark,
  // OR if any single subject was individually failed (F) - matches how
  // real school report cards usually work.
  const anySubjectFailed = subjectResults.some((r) => (r.obtained / r.total) * 100 < 40);
  const status = percentage >= 40 && !anySubjectFailed ? 'Pass' : 'Fail';

  return {
    student: {
      name: student.name,
      studentId: student.studentId,
      roll: student.roll,
      class: student.class,
      session: student.session,
    },
    term: term || subjectResults[0].term,
    subjects: subjectResults.map((r) => ({
      subject: r.subject?.name,
      exam: r.exam?.title,
      obtained: r.obtained,
      total: r.total,
      grade: r.grade,
    })),
    totalMarks,
    obtainedMarks,
    percentage,
    grade: overallGrade,
    status,
    studentDoc: student,
  };
};

module.exports = { buildMarksheet };
