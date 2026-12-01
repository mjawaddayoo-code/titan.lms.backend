const asyncHandler = require('express-async-handler');
const Result = require('../models/Result');
const Student = require('../models/Student');
const AdmissionApplication = require('../models/AdmissionApplication');
const User = require('../models/User');
const { sendResultPublishedEmail, sendEntryTestOutcomeEmail } = require('../utils/email');
const { notifyUser } = require('../utils/notify');
const { buildMarksheet } = require('../utils/buildMarksheet');

const POPULATE = [{ path: 'student' }, { path: 'class' }, { path: 'subject' }, { path: 'exam' }];

// have a real email) that a result was entered/updated for them. Never
// throws - a notification failure must never break saving the result
// itself. "examOrTerm" is whatever the result is tagged with (exam title
// if set, otherwise the subject name, so the email is never blank).
async function notifyResultPublished(populatedResult) {
  try {
    const student = await Student.findById(populatedResult.student._id || populatedResult.student);
    if (!student) return;
    const examOrTerm = populatedResult.exam?.title || populatedResult.subject?.name || 'their recent assessment';
    // Titan policy: only send result-publication emails when the student's
    // overall term result is Pass. Failed students can still view their result
    // in the portal, but do not receive a result email.
    const markSheet = await buildMarksheet({ studentId: student._id.toString(), term: populatedResult.term, session: populatedResult.session });
    if (markSheet.status !== 'Pass') return;

    if (student.email) {
      await sendResultPublishedEmail({
        to: student.email,
        recipientName: student.name,
        studentName: student.name,
        examOrTerm,
      });
    }

    const studentUser = await User.findOne({ student: student._id });
    if (studentUser) {
      await notifyUser({
        userId: studentUser._id,
        type: 'Result',
        title: 'Result Published',
        message: `Your result for ${examOrTerm} has been published.`,
        link: '/student/results',
      });
    }
  } catch (err) {
    console.error('[notifyResultPublished] Failed:', err.message);
  }
}

// @route GET /api/results/public/:rollNumber
// @access Public result lookup by roll number / Student ID. Only published
// marks are returned; no personal contact details are exposed.
const getPublicResultByRoll = asyncHandler(async (req, res) => {
  const rollNumber = String(req.params.rollNumber || '').trim();
  if (!rollNumber) { res.status(400); throw new Error('Please enter your registration number.'); }
  // Accept the exact six-digit entry-test roll and a numeric entry without leading zeros.
  const normalizedRoll = /^\d+$/.test(rollNumber) ? rollNumber.padStart(6, '0') : rollNumber;
  // Entry-test lookup must use the same AdmissionApplication collection as registration.
  const application = await AdmissionApplication.findOne({ $or: [
    { entryTestRollNumber: { $in: [rollNumber, normalizedRoll] } },
    { applicationNo: rollNumber },
  ] }).select('status entryTestResult');
  if (!application || application.entryTestResult === 'unpublished' || !application.entryTestResult) {
    res.status(404); throw new Error('Result has not been published yet.');
  }
  if (application.entryTestResult === 'pass' && application.status !== 'approved') {
    res.status(404); throw new Error('Result has not been published yet.');
  }
  if (application.entryTestResult === 'fail' && application.status !== 'rejected') {
    res.status(404); throw new Error('Result has not been published yet.');
  }
  res.json({ success: true, message: application.entryTestResult === 'pass'
    ? 'Congratulations! You have passed the entry test.'
    : 'Please try again next time.' });
});

// Entry-test applicant list is deliberately separate from enrolled-student results.
const getEntryTestApplicants = asyncHandler(async (_req, res) => {
  // Keep every registration applicant visible after publishing too, so Pass/Fail
  // and applicant names do not disappear from the Results section. Enrolled students
  // are not in this collection and therefore cannot leak into this list.
  const items = await AdmissionApplication.find({})
    .select('name applicationNo entryTestRollNumber status entryTestResult createdAt')
    .sort({ createdAt: -1 });
  res.json({ success: true, items });
});

const publishEntryTestResult = asyncHandler(async (req, res) => {
  const outcome = String(req.body.outcome || '').toLowerCase();
  if (!['pass', 'fail'].includes(outcome)) { res.status(400); throw new Error('Choose Pass or Fail.'); }
  const application = await AdmissionApplication.findById(req.params.id);
  if (!application) { res.status(404); throw new Error('Registration application not found.'); }
  if (application.entryTestResult && application.entryTestResult !== 'unpublished') {
    res.status(409); throw new Error('An entry-test result has already been published for this applicant.');
  }
  application.entryTestResult = outcome;
  application.entryTestPublishedAt = new Date();
  await application.save();
  let outcomeEmailSent = false;
  if (outcome === 'fail') {
    outcomeEmailSent = await sendEntryTestOutcomeEmail({
      to: application.email,
      name: application.name,
      outcome,
      rollNumber: application.entryTestRollNumber,
      reason: 'Your application has been marked as rejected based on the entry-test result.',
    });
  }
  res.json({ success: true, outcomeEmailSent, item: { _id: application._id, applicationNo: application.applicationNo, entryTestRollNumber: application.entryTestRollNumber, entryTestResult: outcome } });
});

// @route   GET /api/results?classId=&studentId=
// @access  Private (admin: all, teacher: assigned classes, student: own only)
const getResults = asyncHandler(async (req, res) => {
  const filter = {};

  if (req.user.role === 'student') {
    filter.student = req.user.student._id;
  } else if (req.user.role === 'teacher') {
    if (req.query.classId) {
      const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
      if (!assigned.includes(req.query.classId.toString())) {
        res.status(403);
        throw new Error('You are not assigned to this class');
      }
      filter.class = req.query.classId;
    } else {
      filter.class = { $in: req.user.teacher.assignedClasses };
    }
  } else {
    if (req.query.classId) filter.class = req.query.classId;
    if (req.query.studentId) filter.student = req.query.studentId;
  }

  const results = await Result.find(filter).populate(POPULATE).sort({ createdAt: -1 });
  res.json({ success: true, items: results });
});

// @route   POST /api/results
// @access  Private (admin, teacher-for-own-classes)
const createResult = asyncHandler(async (req, res) => {
  const { student, class: classId, subject, exam, obtained, total, grade, term, session } = req.body;

  if (!student || !classId || !subject || obtained === undefined || !total || !grade) {
    res.status(400);
    throw new Error('student, class, subject, obtained, total and grade are required');
  }

  if (Number(obtained) < 0 || Number(total) <= 0 || Number(obtained) > Number(total)) {
    res.status(400);
    throw new Error('obtained marks must be between 0 and total marks');
  }

  if (req.user.role === 'teacher') {
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    if (!assigned.includes(classId.toString())) {
      res.status(403);
      throw new Error('You are not assigned to this class');
    }
  }

  try {
    const result = await Result.create({
      student,
      class: classId,
      subject,
      exam: exam || undefined,
      term: term || 'Final Term',
      session,
      obtained,
      total,
      grade,
    });
    const populated = await result.populate(POPULATE);
    notifyResultPublished(populated); // fire-and-forget, never blocks the response
    res.status(201).json({ success: true, item: populated });
  } catch (err) {
    if (err.code === 11000) {
      res.status(409);
      throw new Error('A result for this student/subject/exam/term already exists — edit it instead.');
    }
    throw err;
  }
});

// @route   PUT /api/results/:id
// @access  Private (admin, teacher-for-own-classes)
const updateResult = asyncHandler(async (req, res) => {
  const result = await Result.findById(req.params.id);
  if (!result) {
    res.status(404);
    throw new Error('Result not found');
  }
  if (req.user.role === 'teacher') {
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    if (!assigned.includes(result.class.toString())) {
      res.status(403);
      throw new Error('You are not assigned to this class');
    }
  }

  const nextObtained = req.body.obtained !== undefined ? Number(req.body.obtained) : result.obtained;
  const nextTotal = req.body.total !== undefined ? Number(req.body.total) : result.total;
  if (nextObtained < 0 || nextTotal <= 0 || nextObtained > nextTotal) {
    res.status(400);
    throw new Error('obtained marks must be between 0 and total marks');
  }

  Object.assign(result, req.body);
  try {
    await result.save();
  } catch (err) {
    if (err.code === 11000) {
      res.status(409);
      throw new Error('A result for this student/subject/exam already exists.');
    }
    throw err;
  }
  const populated = await result.populate(POPULATE);
  notifyResultPublished(populated); // fire-and-forget, never blocks the response
  res.json({ success: true, item: populated });
});

// @route   DELETE /api/results/:id
// @access  Private (admin)
const deleteResult = asyncHandler(async (req, res) => {
  const result = await Result.findByIdAndDelete(req.params.id);
  if (!result) {
    res.status(404);
    throw new Error('Result not found');
  }
  res.json({ success: true, message: 'Result deleted' });
});

// @desc    A real school marksheet - one student's results across ALL
//          subjects for a given term (and, if the student has sessions
//          spanning multiple academic years, a given session), aggregated
//          into total marks, obtained marks, percentage, an overall grade,
//          and a Pass/Fail status. This is what the printable Marksheet UI
//          renders - a proper document, not a dashboard card of individual
//          per-subject rows.
// @route   GET /api/results/marksheet?studentId=&term=&session=
// @access  Private (admin, teacher-for-own-classes, student-self)
const getMarksheet = asyncHandler(async (req, res) => {
  const { studentId, term, session } = req.query;
  const targetStudentId = req.user.role === 'student' ? req.user.student._id.toString() : studentId;

  if (!targetStudentId) {
    res.status(400);
    throw new Error('studentId is required');
  }

  if (req.user.role === 'student' && req.user.student._id.toString() !== targetStudentId) {
    res.status(403);
    throw new Error('Not authorized');
  }

  let marksheet;
  try {
    marksheet = await buildMarksheet({ studentId: targetStudentId, term, session });
  } catch (err) {
    res.status(err.status || 500);
    throw err;
  }

  if (req.user.role === 'teacher') {
    const assigned = req.user.teacher.assignedClasses.map((c) => c.toString());
    if (!assigned.includes(marksheet.studentDoc.class._id.toString())) {
      res.status(403);
      throw new Error('You are not assigned to this class');
    }
  }

  const { studentDoc, ...item } = marksheet;
  res.json({ success: true, item });
});


// Bulk import results from CSV or Excel (.xlsx/.xls). Expected columns:
// rollNumber, subject, obtained, total, grade (optional), term (optional), session (optional)
const importResultsFile = asyncHandler(async (req, res) => {
  if (!req.file || !req.file.buffer) {
    res.status(400); throw new Error('Please select a CSV or Excel file');
  }
  let rows;
  const originalName = String(req.file.originalname || '').toLowerCase();
  if (originalName.endsWith('.csv') || req.file.mimetype === 'text/csv') {
    const text = req.file.buffer.toString('utf8').replace(/^\uFEFF/, '');
    const parseLine = (line) => { const cells = []; let cell = ''; let quoted = false; for (let i = 0; i < line.length; i += 1) { const ch = line[i]; if (ch === '"' && quoted && line[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = !quoted; else if (ch === ',' && !quoted) { cells.push(cell.trim()); cell = ''; } else cell += ch; } cells.push(cell.trim()); return cells; };
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    const headers = parseLine(lines.shift() || '');
    rows = lines.map((line) => Object.fromEntries(parseLine(line).map((cell, i) => [headers[i] || `column${i + 1}`, cell])));
  } else {
    const XLSX = require('xlsx');
    const workbook = XLSX.read(req.file.buffer, { type: 'buffer', raw: false });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
  }
  if (!rows.length) { res.status(400); throw new Error('The uploaded file has no data rows'); }

  const normalize = (v) => String(v || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  const value = (row, ...keys) => {
    const wanted = keys.map(normalize);
    const key = Object.keys(row).find((k) => wanted.includes(normalize(k)));
    return key === undefined ? '' : String(row[key] ?? '').trim();
  };
  const errors = []; let imported = 0; let skipped = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]; const line = i + 2;
    try {
      let rollNumber = value(row, 'rollNumber', 'roll no', 'roll', 'studentId', 'student id');
      if (/^\d{1,6}$/.test(rollNumber)) rollNumber = rollNumber.padStart(6, '0');
      const subjectName = value(row, 'subject', 'subjectName', 'courseSubject');
      const obtainedRaw = value(row, 'obtained', 'obtainedMarks', 'marksObtained');
      const totalRaw = value(row, 'total', 'totalMarks', 'maximumMarks');
      const term = value(row, 'term', 'examTerm') || 'Final Term';
      const session = value(row, 'session', 'academicSession') || undefined;
      if (!rollNumber || !subjectName || obtainedRaw === '' || totalRaw === '') throw new Error('Required columns: rollNumber, subject, obtained, total');
      const student = await Student.findOne({ studentId: rollNumber, status: 'Active' });
      if (!student) throw new Error(`Student roll number ${rollNumber} was not found`);
      const subject = await require('../models/Subject').findOne({ name: { $regex: `^${subjectName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } });
      if (!subject) throw new Error(`Subject "${subjectName}" was not found`);
      const obtained = Number(obtainedRaw); const total = Number(totalRaw);
      if (!Number.isFinite(obtained) || !Number.isFinite(total) || total <= 0 || obtained < 0 || obtained > total) throw new Error('Marks must be valid numbers and obtained cannot exceed total');
      const pct = obtained / total * 100;
      const grade = value(row, 'grade') || (pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B' : pct >= 60 ? 'C' : pct >= 50 ? 'D' : 'F');
      const existing = await Result.findOne({ student: student._id, subject: subject._id, term, session: session || student.session || undefined });
      const payload = { student: student._id, class: student.class, subject: subject._id, term, session: session || student.session, obtained, total, grade };
      if (existing) { Object.assign(existing, payload); await existing.save(); }
      else await Result.create(payload);
      imported += 1;
    } catch (err) { skipped += 1; errors.push({ row: line, message: err.message }); }
  }
  res.json({ success: true, imported, skipped, errors });
});

module.exports = { getResults, createResult, updateResult, deleteResult, getMarksheet, getPublicResultByRoll, getEntryTestApplicants, publishEntryTestResult, importResultsFile };
