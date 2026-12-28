const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { signToken } = require('../middleware/authMiddleware');
const { HttpError, str } = require('../utils/http');

// Compared against when there is no such user, so both cases take as long.
const DUMMY_HASH = bcrypt.hashSync('no such user', 10);

function readPassword(value, name = 'Password') {
  if (typeof value !== 'string' || value.length < 8) throw new HttpError(400, `${name} must be at least 8 characters`);
  // bcrypt ignores everything after 72 bytes
  if (Buffer.byteLength(value) > 72) throw new HttpError(400, `${name} must be at most 72 bytes`);
  return value;
}

exports.checkPassword = async (user, password) => {
  const matches = await bcrypt.compare(typeof password === 'string' ? password : '', user?.password || DUMMY_HASH);
  return Boolean(user?.password) && matches;
};

exports.register = async (req, res) => {
  const email = str(req.body.email, 'Email', { required: true, max: 254 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address');
  const password = readPassword(req.body.password);
  const name = str(req.body.name, 'Name', { max: 100 });
  let user;
  try {
    user = await User.create({ email, password, name });
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'An account with this email already exists');
    throw error;
  }
  res.status(201).json({ success: true, token: signToken(user) });
};

exports.login = async (req, res) => {
  const email = str(req.body.email, 'Email', { required: true, max: 254 });
  const user = await User.findOne({ email }).select('+password');
  if (!await exports.checkPassword(user, req.body.password)) throw new HttpError(401, 'Invalid credentials');
  res.json({ success: true, token: signToken(user) });
};

/** Changing the password signs out every other session. */
exports.changePassword = async (req, res) => {
  const user = await User.findById(req.user.id).select('+password');
  // Accounts created through Google or GitHub have no password to confirm yet.
  if (user.password && !await exports.checkPassword(user, req.body.currentPassword)) {
    throw new HttpError(403, 'Current password is incorrect');
  }
  user.password = readPassword(req.body.newPassword, 'New password');
  user.tokenVersion += 1;
  await user.save();
  res.json({ success: true, token: signToken(user) });
};

exports.logoutAll = async (req, res) => {
  await User.updateOne({ _id: req.user.id }, { $inc: { tokenVersion: 1 } });
  res.json({ success: true });
};
