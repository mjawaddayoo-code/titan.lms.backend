/**
 * Generates a default login password from a person's first name instead of
 * their system-generated ID, e.g. "Ahmed Raza" -> "Ahmed@482".
 * Falls back to a generic word if the name has no usable letters (e.g. a
 * name made only of numbers/symbols), so this never throws or returns an
 * empty/undefined password.
 */
const generatePasswordFromName = (name) => {
  const firstWord = String(name || '').trim().split(/\s+/)[0] || '';
  const lettersOnly = firstWord.replace(/[^a-zA-Z]/g, '');
  const base = lettersOnly
    ? lettersOnly.charAt(0).toUpperCase() + lettersOnly.slice(1).toLowerCase()
    : 'User';
  const suffix = Math.floor(100 + Math.random() * 900); // 3-digit, e.g. 482
  return `${base}@${suffix}`;
};

module.exports = { generatePasswordFromName };
