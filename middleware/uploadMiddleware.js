const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('../config/cloudinary');

/**
 * Creates a configured multer instance that streams uploads directly to a
 * Cloudinary folder. Used for student/teacher photos, school logo,
 * assignment attachments, etc. Keep folders separate so the media library
 * stays organized: e.g. upload('titan/students'), upload('titan/logos').
 */
const upload = (folder, allowedFormats = ['jpg', 'jpeg', 'png', 'webp']) => {
  const storage = new CloudinaryStorage({
    cloudinary,
    params: {
      folder: `titan-lms/${folder}`,
      allowed_formats: allowedFormats,
      // width/height limit keeps dimensions sane, and quality/format 'auto'
      // lets Cloudinary pick the smallest file size that still keeps text
      // and photos readable (e.g. serves WebP to browsers that support it,
      // compresses more aggressively on busy photos than on flat scans).
      // This is what keeps ANY image uploaded through this app - profile
      // photos, and any future scanned marksheet/result image - small
      // enough that storing many of them per student never slows the app
      // down, without ever storing the raw bytes in MongoDB itself.
      transformation: [{ width: 1000, height: 1000, crop: 'limit', quality: 'auto:good', fetch_format: 'auto' }],
    },
  });

  return multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  });
};

// Generic document upload (assignment attachments, receipts) - no image transform
const uploadDocument = (folder) => {
  const storage = new CloudinaryStorage({
    cloudinary,
    params: {
      folder: `titan-lms/${folder}`,
      resource_type: 'auto',
    },
  });
  return multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });
};

module.exports = { upload, uploadDocument };
