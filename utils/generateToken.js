const jwt = require('jsonwebtoken');

/**
 * Issues a signed JWT carrying only the user's id and role.
 * Every downstream authorization check re-fetches the user's current
 * record from the database rather than trusting claims in the token.
 */
const generateToken = (userId, role) => {
  return jwt.sign({ id: userId, role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
};

module.exports = generateToken;
