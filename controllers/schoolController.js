const asyncHandler = require('express-async-handler');
const School = require('../models/School');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const Class = require('../models/Class');

// @desc    Get the school branding/config (public - landing page needs it pre-login)
// @route   GET /api/school
// @access  Public
const getSchool = asyncHandler(async (req, res) => {
  let school = await School.findOne();
  if (!school) school = await School.create({});
  res.json({ success: true, item: school });
});

// @desc    Update school branding/config. Updating here automatically
//          reflects everywhere the frontend reads from GET /api/school
//          (landing page, sidebars, login, ID cards, PDFs, footer).
// @route   PUT /api/school
// @access  Private (admin)
const updateSchool = asyncHandler(async (req, res) => {
  let school = await School.findOne();
  if (!school) school = new School({});

  const fields = [
    'schoolName',
    'schoolLogo',
    'schoolAddress',
    'schoolPhone',
    'schoolEmail',
    'schoolWebsite',
    'schoolMotto',
    'academicSession',
  ];
  fields.forEach((f) => {
    if (req.body[f] !== undefined) school[f] = req.body[f];
  });

  await school.save();
  res.json({ success: true, item: school });
});

// @desc    Live headline numbers for the public landing page - total &
//          currently-active students/teachers, and how many classes run.
//          Deliberately public and read-only (counts only, no personal
//          data) so the marketing page can show them before login.
// @route   GET /api/school/stats
// @access  Public
const getStats = asyncHandler(async (req, res) => {
  const [totalStudents, activeStudents, totalTeachers, activeTeachers, totalClasses] =
    await Promise.all([
      Student.countDocuments({}),
      Student.countDocuments({ status: 'Active' }),
      Teacher.countDocuments({}),
      Teacher.countDocuments({ status: 'Active' }),
      Class.countDocuments({}),
    ]);

  res.json({
    success: true,
    item: {
      totalStudents,
      activeStudents,
      totalTeachers,
      activeTeachers,
      totalClasses,
    },
  });
});

module.exports = { getSchool, updateSchool, getStats };
