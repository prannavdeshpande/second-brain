const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { jwtSecret } = require('../config/env');
const { HttpError, asyncHandler } = require('../utils/http');

exports.signToken = (user) => jwt.sign(
  { id: user.id, v: user.tokenVersion || 0 }, jwtSecret, { algorithm: 'HS256', expiresIn: '30d' }
);

exports.protect = asyncHandler(async (req, res, next) => {
  const denied = new HttpError(401, 'Not authorized to access this route');
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw denied;
  let claims;
  try {
    claims = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw denied;
  }
  const user = await User.findById(claims.id);
  if (!user || (claims.v || 0) !== (user.tokenVersion || 0)) throw denied;
  req.user = user;
  next();
});
