const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');

/**
 * QR codes never encode personal data (name, class, contact info) directly.
 * Instead they carry a short-lived-signature-free but tamper-proof token
 * (subjectType + subjectId + a random nonce, signed with QR_SECRET). The
 * scanning endpoint verifies the signature, then looks up the actual
 * student/teacher record server-side before returning any personal data.
 */
const signQrToken = (subjectType, subjectId) => {
  return jwt.sign(
    { subjectType, subjectId, nonce: require('crypto').randomBytes(8).toString('hex') },
    process.env.QR_SECRET
  );
};

const verifyQrToken = (token) => {
  return jwt.verify(token, process.env.QR_SECRET); // throws if invalid/tampered
};

/**
 * Generates a printable QR code as a base64 data URL for a given signed token.
 */
const generateQrImage = async (token) => {
  return QRCode.toDataURL(token, { errorCorrectionLevel: 'M', margin: 1, width: 300 });
};

module.exports = { signQrToken, verifyQrToken, generateQrImage };
