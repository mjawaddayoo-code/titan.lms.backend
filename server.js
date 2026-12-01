require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const connectDB = require('./config/db');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');

// Routes
const authRoutes = require('./routes/authRoutes');
const studentRoutes = require('./routes/studentRoutes');
const teacherRoutes = require('./routes/teacherRoutes');
const classRoutes = require('./routes/classRoutes');
const subjectRoutes = require('./routes/subjectRoutes');
const assignmentRoutes = require('./routes/assignmentRoutes');
const quizRoutes = require('./routes/quizRoutes');
const examRoutes = require('./routes/examRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const resultRoutes = require('./routes/resultRoutes');
const voucherRoutes = require('./routes/voucherRoutes');
const announcementRoutes = require('./routes/announcementRoutes');
const idCardRoutes = require('./routes/idCardRoutes');
const schoolRoutes = require('./routes/schoolRoutes');
const reportRoutes = require('./routes/reportRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const receptionRoutes = require('./routes/receptionRoutes');
const staffRoutes = require('./routes/staffRoutes');
const financeRoutes = require('./routes/financeRoutes');
const eventRoutes = require('./routes/eventRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const messageRoutes = require('./routes/messageRoutes');
const contactInquiryRoutes = require('./routes/contactInquiryRoutes');
const salaryRoutes = require('./routes/salaryRoutes');
const adminRoutes = require('./routes/adminRoutes');
const admissionRoutes = require('./routes/admissionRoutes');
const courseRoutes = require('./routes/courseRoutes');

const app = express();

// ---- CORS -----------------------------------------------------------------
// CLIENT_ORIGIN can hold one or more comma-separated frontend URLs, e.g.
//   CLIENT_ORIGIN=https://titan-lms-omega.vercel.app,https://www.mysite.com
// Trailing slashes are ignored. localhost is always allowed for development.
// Use CLIENT_ORIGIN=* to allow every origin (not recommended for production).
const normalize = (o) => String(o || '').trim().replace(/\/+$/, '');
// Always-allowed frontends, so login works even if CLIENT_ORIGIN is missing
// or was changed without a redeploy. Add more via CLIENT_ORIGIN.
const BUILT_IN_ORIGINS = ['http://localhost:5173', 'https://titan-lms-omega.vercel.app'];
const allowedOrigins = [
  ...BUILT_IN_ORIGINS,
  ...(process.env.CLIENT_ORIGIN || '').split(',').map(normalize).filter(Boolean),
];

const isAllowedOrigin = (origin) => {
  if (!origin) return true; // same-origin / curl / server-to-server
  const o = normalize(origin);
  if (allowedOrigins.includes('*') || allowedOrigins.includes(o)) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
};

const corsOptions = {
  // Return false (not an Error) for unknown origins so the browser gets a
  // clean CORS refusal instead of a 500 with no headers at all.
  origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  optionsSuccessStatus: 204,
};

// CORS must run before everything else so even error responses carry headers.
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// ---- Database -------------------------------------------------------------
// Awaited per request: on Vercel (serverless) there is no long-lived process
// to connect once at boot. A failure returns a JSON error (with CORS headers)
// instead of crashing the function.
app.use(async (req, res, next) => {
  if (req.method === 'OPTIONS') return next();
  try {
    await connectDB();
    next();
  } catch (err) {
    console.error(`MongoDB connection error: ${err.message}`);
    res.status(503).json({ success: false, message: 'Database is not reachable right now. Check MONGO_URI and Atlas network access.' });
  }
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}

app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'Titan LMS API is running', cors: 'v2', allowedOrigins, time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/teachers', teacherRoutes);
app.use('/api/classes', classRoutes);
app.use('/api/subjects', subjectRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/quizzes', quizRoutes);
// Was implemented (routes/examRoutes.js + controllers/examController.js)
// but never mounted here, so GET/POST /api/exams 404'd for every role.
app.use('/api/exams', examRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/results', resultRoutes);
// Unified fee voucher system (replaces the old per-charge Fee model/routes).
app.use('/api/vouchers', voucherRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/id-cards', idCardRoutes);
app.use('/api/school', schoolRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/reception', receptionRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/contact-inquiries', contactInquiryRoutes);
app.use('/api/salaries', salaryRoutes);
app.use('/api/admins', adminRoutes);
app.use('/api/admissions', admissionRoutes);
app.use('/api/courses', courseRoutes);

app.use(notFound);
app.use(errorHandler);

// Vercel imports `app` as a serverless handler, so only listen when the file
// is started directly (local dev / Render / Railway).
if (!process.env.VERCEL) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`Titan LMS backend running on port ${PORT} [${process.env.NODE_ENV || 'development'}]`);
  });
}

module.exports = app;