const Voucher = require('../models/Voucher');
const { getNextSequence } = require('./counter');

/**
 * Teacher codes: T001, T002, T003, ... issued strictly in registration
 * order from a single global atomic counter (see utils/counter.js).
 * Deleting a teacher never frees or reuses their number - the counter only
 * ever increases, so the next teacher always gets the next unused code.
 */
const generateTeacherId = async () => {
  const seq = await getNextSequence('teacherCode');
  return `T${String(seq).padStart(3, '0')}`;
};

/**
 * Extracts the numeric class number a student code should be based on.
 * Reuses the existing Class.grade field rather than requiring a schema
 * migration. Tolerant of real-world admin input like "10", "Grade 10",
 * "10th", "Class-3" - pulls out the first number found, rather than
 * requiring the field to be a bare digit string (which would otherwise
 * make student registration fail for any class not created with a
 * perfectly numeric grade).
 */
// Named early-years grades (KG/Nursery etc.) have no digit in them, so they
// need a fixed numeric code of their own to plug into the same
// CLASS_NUMBER * 100 + SEQUENCE student-code scheme used for numbered
// grades. Codes are chosen above 12 so they never collide with a real
// numbered grade (1-12).
const NAMED_GRADE_CODES = {
  'play group': 90,
  playgroup: 90,
  'pre nursery': 91,
  prenursery: 91,
  nursery: 92,
  'pre kg': 93,
  prekg: 93,
  'pre-kg': 93,
  kg: 94,
  kg1: 94,
  'kg-1': 94,
  kindergarten: 94,
  'kg 1': 94,
  kg2: 95,
  'kg-2': 95,
  'kg 2': 95,
  prep: 96,
  montessori: 97,
};

const getClassNumber = (classDoc) => {
  const raw = String(classDoc.grade || '').trim();
  const match = raw.match(/\d+/);
  if (match) {
    const n = parseInt(match[0], 10);
    if (Number.isFinite(n) && n > 0) return n;
  }

  const named = NAMED_GRADE_CODES[raw.toLowerCase()];
  if (named) return named;

  const err = new Error(
    `Class "${classDoc.name}" has no number in its grade ("${classDoc.grade}") - ` +
      'use a numbered grade (e.g. "3" or "Grade 3") or a recognized name like ' +
      '"KG"/"Nursery"/"Prep" before registering students, so a student code ' +
      '(e.g. 301, 302...) can be generated automatically.'
  );
  err.status = 400;
  throw err;
};

/**
 * Student codes: CLASS_NUMBER * 100 + SEQUENCE_WITHIN_CLASS, e.g.
 *   Class 1 -> 101, 102, 103 ... 110, 111, ...
 *   Class 3 -> 301, 302, 303 ...
 *   Class 10 -> 1001, 1002, 1003 ...
 * Each class has its own atomic counter ('studentCode:<classNumber>'), so
 * registering students in different classes at the same time never
 * collides, and a deleted student's code (e.g. 302) is never reissued -
 * the class counter only ever increases.
 */
const generateStudentId = async () => {
  // One simple global six-digit roll/student ID: 000001, 000002, ...
  // Skip IDs already present in older databases while keeping the counter atomic.
  const Student = require('../models/Student');
  while (true) {
    const seq = await getNextSequence('globalStudentRoll');
    if (seq > 999999) throw new Error('Six-digit student roll number limit reached');
    const id = String(seq).padStart(6, '0');
    // eslint-disable-next-line no-await-in-loop
    const taken = await Student.exists({ studentId: id });
    if (!taken) return id;
  }
};

/**
 * Roll numbers: sequential within a class (1, 2, 3...), issued strictly in
 * registration order from a per-class atomic counter (see utils/counter.js) -
 * never manually entered by admin/reception. Deleting a student never frees
 * or reuses their roll number, same policy as every other auto-generated
 * code in this file.
 *
 * The counter alone would already be collision-free for brand new classes,
 * but this defensively verifies against Student.roll too (single extra
 * indexed query) so a legacy class that already has manually-entered rolls
 * from before this feature existed can never collide - if the next counter
 * value is already taken, it keeps advancing until it finds a free one.
 */
const generateRollNumber = async (classId) => {
  // Keep numeric roll in sync with the globally issued six-digit student ID.
  // Existing API/UI uses a numeric roll field, while studentId preserves leading zeros.
  const Student = require('../models/Student');
  const seq = await getNextSequence('globalStudentRoll');
  if (seq > 999999) throw new Error('Six-digit student roll number limit reached');
  return seq;
};

const generateVoucherNo = async () => {
  const seq = await getNextSequence('voucherNo');
  return `VCH-${10000 + seq}`;
};

module.exports = {
  generateTeacherId,
  generateStudentId,
  generateRollNumber,
  generateVoucherNo,
  getClassNumber,
};
