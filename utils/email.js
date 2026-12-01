const nodemailer = require('nodemailer');
const School = require('../models/School');

// Lazily-created singleton transporter. If SMTP env vars aren't set, this
// stays null and every send*Email() call below becomes a harmless no-op
// (logged, not thrown) - so the rest of the app (student/teacher creation)
// keeps working exactly as before even with zero email configuration.
let transporter = null;
let warnedNoConfig = false;

function getTransporter() {
  if (transporter) return transporter;

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
    if (!warnedNoConfig) {
      console.warn(
        '[email] SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS not set in .env - ' +
          'login-details emails will be skipped (code is ready, just not configured).'
      );
      warnedNoConfig = true;
    }
    return null;
  }

  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: process.env.SMTP_SECURE === 'true', // true for port 465, false for 587/25
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });

  return transporter;
}

// Best-effort send - never throws, so a broken/missing SMTP config can never
// break student/teacher creation. Returns true if the email was actually
// sent, false if it was skipped or failed (caller can surface this to the
// admin as a small "email not sent" note if it wants to).
async function sendMail({ to, subject, html, text }) {
  const t = getTransporter();
  if (!t) return false;

  try {
    const school = (await School.findOne()) || {};
    const fromName = school.schoolName || 'Titan LMS';
    const fromAddress = process.env.SMTP_FROM || process.env.SMTP_USER;

    await t.sendMail({
      from: `"${fromName}" <${fromAddress}>`,
      to,
      subject,
      text,
      html,
    });
    return true;
  } catch (err) {
    console.error('[email] Failed to send mail:', err.message);
    return false;
  }
}

function loginDetailsHtml({ schoolName, roleLabel, name, portalId, email, password, loginUrl }) {
  return `
  <div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto; color: #111827;">
    <h2 style="color: #4F46E5; margin-bottom: 4px;">${schoolName}</h2>
    <p style="color: #64748B; margin-top: 0;">${roleLabel} account created</p>
    <p>Hi ${name},</p>
    <p style="font-size:16px;line-height:1.6">Congratulations! Your entry test has been passed and your admission to ${schoolName} has been approved. We are delighted to welcome you.</p><p>Keep the following login details safe. You will be asked to change your temporary password after your first login.</p>
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
      <tr>
        <td style="padding: 8px 0; color: #64748B; font-size: 13px;">${roleLabel} ID</td>
        <td style="padding: 8px 0; font-weight: 600;">${portalId}</td>
      </tr>
      <tr>
        <td style="padding: 8px 0; color: #64748B; font-size: 13px;">Email</td>
        <td style="padding: 8px 0; font-weight: 600;">${email}</td>
      </tr>
      <tr>
        <td style="padding: 8px 0; color: #64748B; font-size: 13px;">Password</td>
        <td style="padding: 8px 0; font-weight: 600; font-family: monospace;">${password}</td>
      </tr>
    </table>
    ${loginUrl ? `<p><a href="${loginUrl}" style="background:#4F46E5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;display:inline-block;">Log in</a></p>` : ''}
    <p style="color: #64748B; font-size: 12px; margin-top: 24px;">
      For security, please log in and change your password as soon as possible.
      If you weren't expecting this email, please contact the school office.
    </p>
  </div>`;
}

// @desc  Email a newly-created student their login details.
async function sendStudentWelcomeEmail({ name, email, password, studentId }) {
  const school = (await School.findOne()) || {};
  const schoolName = school.schoolName || 'Titan LMS';
  const loginUrl = process.env.CLIENT_ORIGIN ? `${process.env.CLIENT_ORIGIN}/login` : null;

  return sendMail({
    to: email,
    subject: `Your ${schoolName} student account`,
    html: loginDetailsHtml({ schoolName, roleLabel: 'Student', name, portalId: studentId, email, password, loginUrl }),
    text: `Your ${schoolName} student account\n\nStudent ID: ${studentId}\nEmail: ${email}\nPassword: ${password}`,
  });
}

// @desc  Email a newly-created teacher their login details.
async function sendTeacherWelcomeEmail({ name, email, password, teacherId }) {
  const school = (await School.findOne()) || {};
  const schoolName = school.schoolName || 'Titan LMS';
  const loginUrl = process.env.CLIENT_ORIGIN ? `${process.env.CLIENT_ORIGIN}/login` : null;

  return sendMail({
    to: email,
    subject: `Your ${schoolName} teacher account`,
    html: loginDetailsHtml({ schoolName, roleLabel: 'Teacher', name, portalId: teacherId, email, password, loginUrl }),
    text: `Your ${schoolName} teacher account\n\nTeacher ID: ${teacherId}\nEmail: ${email}\nPassword: ${password}`,
  });
}

// @desc  Email a newly-created staff account (e.g. receptionist) their
//        login details - the generic "Your Account Has Been Created"
//        email for any role that doesn't have its own dedicated
//        welcome-email function above.
async function sendAccountCreatedEmail({ name, email, password, roleLabel, courseDetails }) {
  const school = (await School.findOne()) || {};
  const schoolName = school.schoolName || 'Titan Training Center';
  const loginUrl = process.env.CLIENT_ORIGIN ? `${process.env.CLIENT_ORIGIN}/login` : null;

  return sendMail({
    to: email,
    subject: roleLabel === 'Student' ? `Titan Welcome — Student Account Approved${courseDetails?.rollNumber ? ` (Roll No. ${courseDetails.rollNumber})` : ''}` : `${schoolName} — Your Account Has Been Created`,
    html: `${loginDetailsHtml({ schoolName, roleLabel, name, portalId: roleLabel, email, password, loginUrl })}${courseDetails ? `<div style="font-family:Arial,sans-serif;max-width:480px;margin:12px auto;padding:16px;border:1px solid #d9bd7c;border-radius:12px;color:#152352"><h3 style="margin:0 0 10px;color:#152352">Your Titan student details</h3>${courseDetails.entryTestRollNumber ? `<p style="margin:5px 0"><strong>Entry Test Roll Number:</strong> ${courseDetails.entryTestRollNumber}</p>` : ''}${courseDetails.rollNumber ? `<p style="margin:5px 0"><strong>Student Roll Number:</strong> ${courseDetails.rollNumber}</p>` : ''}${courseDetails.cnic ? `<p style="margin:5px 0"><strong>CNIC / B-Form:</strong> ${courseDetails.cnic}</p>` : ''}<p style="margin:5px 0"><strong>Course:</strong> ${courseDetails.course || 'To be confirmed'}</p><p style="margin:5px 0"><strong>Batch:</strong> ${courseDetails.batch || 'To be confirmed'}</p><p style="margin:5px 0"><strong>Days:</strong> ${courseDetails.days || 'To be confirmed'}</p><p style="margin:5px 0"><strong>Time:</strong> ${courseDetails.time || 'To be confirmed'}</p><p style="margin:5px 0"><strong>Duration:</strong> ${courseDetails.duration || 'To be confirmed'}</p><p style="margin:5px 0"><strong>Campus / City:</strong> ${courseDetails.location || 'To be confirmed'}</p></div>` : ''}`,
    text: `Welcome to Titan Training Center. Your account has been approved.\n\nRole: ${roleLabel}\nEmail: ${email}\nPassword: ${password}${courseDetails ? `\nEntry Test Roll Number: ${courseDetails.entryTestRollNumber || 'Not provided'}\nStudent Roll Number: ${courseDetails.rollNumber || 'To be confirmed'}\nCNIC / B-Form: ${courseDetails.cnic || 'Not provided'}\n\nCourse: ${courseDetails.course || 'To be confirmed'}\nBatch: ${courseDetails.batch || 'To be confirmed'}\nDays: ${courseDetails.days || 'To be confirmed'}\nTime: ${courseDetails.time || 'To be confirmed'}\nDuration: ${courseDetails.duration || 'To be confirmed'}\nCampus / City: ${courseDetails.location || 'To be confirmed'}` : ''}`,
  });
}

// Send a clear entry-test outcome email to applicants who did not pass.
async function sendEntryTestOutcomeEmail({ to, name, outcome, rollNumber, reason }) {
  if (!to) return false;
  const school = (await School.findOne()) || {};
  const schoolName = school.schoolName || 'Titan Training Center';
  const passed = String(outcome).toLowerCase() === 'pass';
  const title = passed ? 'Congratulations — Entry Test Passed!' : 'Your Titan Entry Test Result';
  const message = passed
    ? 'Congratulations! You have passed the entry test.'
    : 'Thank you for applying to Titan Training Center. Unfortunately, you did not pass the entry test this time. Please try again next time.';
  return sendMail({
    to,
    subject: `${schoolName} — ${title}`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#172033;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden"><div style="background:#243b64;padding:24px;color:#fff"><h1 style="margin:0;font-size:23px">${schoolName}</h1><p style="margin:8px 0 0;color:#e2e8f0">Entry Test Result</p></div><div style="padding:26px"><p>Dear ${name || 'Applicant'},</p><h2 style="color:${passed ? '#166534' : '#243b64'}">${title}</h2><p style="font-size:16px;line-height:1.7">${message}</p>${rollNumber ? `<p style="padding:12px;background:#f1f5f9;border-radius:8px"><strong>Entry Test Roll Number:</strong> ${rollNumber}</p>` : ''}${reason && !passed ? `<p>${reason}</p>` : ''}<p style="line-height:1.7">${passed ? 'Your application is approved. Your student account login details will be provided in a separate email once account setup is complete.' : 'We appreciate your interest in learning with us and encourage you to apply again in the future.'}</p><p style="margin-top:28px">Regards,<br/><strong>Admissions Team</strong><br/>${schoolName}</p></div></div>`,
    text: `Dear ${name || 'Applicant'},\n\n${title}\n\n${message}${rollNumber ? `\nEntry Test Roll Number: ${rollNumber}` : ''}${reason && !passed ? `\n${reason}` : ''}\n\nRegards,\nAdmissions Team\n${schoolName}`,
  });
}

function voucherHtml({ schoolName, studentName, voucherNo, amount, dueDate, status }) {
  return `
  <div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto; color: #111827;">
    <h2 style="color: #4F46E5; margin-bottom: 4px;">${schoolName}</h2>
    <p style="color: #64748B; margin-top: 0;">Fee voucher generated</p>
    <p>A new fee voucher has been generated for <strong>${studentName}</strong>.</p>
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
      <tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Voucher No.</td><td style="padding: 8px 0; font-weight: 600;">${voucherNo}</td></tr>
      <tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Amount</td><td style="padding: 8px 0; font-weight: 600;">${amount}</td></tr>
      <tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Due Date</td><td style="padding: 8px 0; font-weight: 600;">${dueDate}</td></tr>
      <tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Status</td><td style="padding: 8px 0; font-weight: 600;">${status}</td></tr>
    </table>
    <p style="color: #64748B; font-size: 12px; margin-top: 24px;">
      Please log in to the parent/student portal to view the full voucher and make payment before the due date.
    </p>
  </div>`;
}

// @desc  Email a parent/student that a new fee voucher has been generated.
async function sendVoucherEmail({ to, studentName, voucherNo, amount, dueDate, status }) {
  if (!to) return false;
  const school = (await School.findOne()) || {};
  const schoolName = school.schoolName || 'Titan LMS';
  return sendMail({
    to,
    subject: `${schoolName} fee voucher ${voucherNo}`,
    html: voucherHtml({ schoolName, studentName, voucherNo, amount, dueDate, status }),
    text: `Fee voucher ${voucherNo} for ${studentName}\nAmount: ${amount}\nDue: ${dueDate}\nStatus: ${status}`,
  });
}

function paymentReceiptHtml({ schoolName, studentName, voucherNo, receiptNo, amount, method, date }) {
  return `
  <div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto; color: #111827;">
    <h2 style="color: #4F46E5; margin-bottom: 4px;">${schoolName}</h2>
    <p style="color: #64748B; margin-top: 0;">Payment received</p>
    <p>We've received a payment for <strong>${studentName}</strong>. Thank you!</p>
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
      <tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Voucher No.</td><td style="padding: 8px 0; font-weight: 600;">${voucherNo}</td></tr>
      <tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Receipt No.</td><td style="padding: 8px 0; font-weight: 600;">${receiptNo}</td></tr>
      <tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Amount Paid</td><td style="padding: 8px 0; font-weight: 600;">${amount}</td></tr>
      <tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Method</td><td style="padding: 8px 0; font-weight: 600;">${method}</td></tr>
      <tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Date</td><td style="padding: 8px 0; font-weight: 600;">${date}</td></tr>
    </table>
  </div>`;
}

// @desc  Email a parent/student a receipt after a fee payment is recorded.
async function sendPaymentReceiptEmail({ to, studentName, voucherNo, receiptNo, amount, method, date }) {
  if (!to) return false;
  const school = (await School.findOne()) || {};
  const schoolName = school.schoolName || 'Titan LMS';
  return sendMail({
    to,
    subject: `${schoolName} payment receipt ${receiptNo}`,
    html: paymentReceiptHtml({ schoolName, studentName, voucherNo, receiptNo, amount, method, date }),
    text: `Receipt ${receiptNo} for voucher ${voucherNo}\nStudent: ${studentName}\nAmount: ${amount}\nMethod: ${method}\nDate: ${date}`,
  });
}

function eventHtml({ schoolName, title, description, date, startTime, endTime, location }) {
  return `
  <div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto; color: #111827;">
    <h2 style="color: #4F46E5; margin-bottom: 4px;">${schoolName}</h2>
    <p style="color: #64748B; margin-top: 0;">New event</p>
    <h3 style="margin-bottom: 4px;">${title}</h3>
    ${description ? `<p>${description}</p>` : ''}
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
      <tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Date</td><td style="padding: 8px 0; font-weight: 600;">${date}</td></tr>
      ${startTime ? `<tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Time</td><td style="padding: 8px 0; font-weight: 600;">${startTime}${endTime ? ` - ${endTime}` : ''}</td></tr>` : ''}
      ${location ? `<tr><td style="padding: 8px 0; color: #64748B; font-size: 13px;">Location</td><td style="padding: 8px 0; font-weight: 600;">${location}</td></tr>` : ''}
    </table>
  </div>`;
}

// @desc  Email event-notification recipients when a new event is created.
async function sendEventEmail({ to, title, description, date, startTime, endTime, location }) {
  if (!to) return false;
  const school = (await School.findOne()) || {};
  const schoolName = school.schoolName || 'Titan LMS';
  return sendMail({
    to,
    subject: `${schoolName} event: ${title}`,
    html: eventHtml({ schoolName, title, description, date, startTime, endTime, location }),
    text: `${title}\n${description || ''}\nDate: ${date}${startTime ? ` ${startTime}-${endTime || ''}` : ''}${location ? `\nLocation: ${location}` : ''}`,
  });
}


function resultPublishedHtml({ schoolName, recipientName, studentName, examOrTerm }) {
  return `
  <div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto; color: #111827;">
    <h2 style="color: #4F46E5; margin-bottom: 4px;">${schoolName}</h2>
    <p style="color: #64748B; margin-top: 0;">Result Published</p>
    <p>Dear ${recipientName},</p>
    <p>The result of <strong>${studentName}</strong> for <strong>${examOrTerm}</strong> has been published.</p>
    <p style="color: #64748B; font-size: 12px; margin-top: 24px;">
      Please log in to Titan LMS to view the complete result.
    </p>
  </div>`;
}

// @desc  Email a parent (and the student, if they have an email) when a
//        result is entered/updated for them.
async function sendResultPublishedEmail({ to, recipientName, studentName, examOrTerm }) {
  if (!to) return false;
  const school = (await School.findOne()) || {};
  const schoolName = school.schoolName || 'Titan LMS';
  return sendMail({
    to,
    subject: `${schoolName} — Result Published`,
    html: resultPublishedHtml({ schoolName, recipientName, studentName, examOrTerm }),
    text: `The result of ${studentName} for ${examOrTerm} has been published. Log in to Titan LMS to view it.`,
  });
}

module.exports = {
  sendMail,
  sendStudentWelcomeEmail,
  sendTeacherWelcomeEmail,
  sendAccountCreatedEmail,
  sendEntryTestOutcomeEmail,
  sendResultPublishedEmail,
  sendVoucherEmail,
  sendPaymentReceiptEmail,
  sendEventEmail,
};
