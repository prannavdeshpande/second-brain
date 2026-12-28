const mongoose = require('mongoose');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Read an optional string from user input. Rejecting other types also keeps
 * objects such as {"$ne": null} out of database filters.
 */
function str(value, name, { required = false, max = 500 } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError(400, `${name} is required`);
    return undefined;
  }
  if (typeof value !== 'string') throw new HttpError(400, `${name} must be text`);
  const text = value.trim();
  if (required && !text) throw new HttpError(400, `${name} is required`);
  if (text.length > max) throw new HttpError(400, `${name} must be at most ${max} characters`);
  return text;
}

function bool(value, name) {
  if (value === undefined) return undefined;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  throw new HttpError(400, `${name} must be true or false`);
}

function id(value, name = 'id') {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) throw new HttpError(400, `Invalid ${name}`);
  return new mongoose.Types.ObjectId(value);
}

/** Accepts an array or a comma-separated string. */
function tags(value) {
  if (value === undefined) return undefined;
  const list = Array.isArray(value) ? value : (str(value, 'tags', { max: 2000 }) || '').split(',');
  const clean = [...new Set(list.map((tag) => str(tag, 'tag', { max: 50 })).filter(Boolean))];
  if (clean.length > 20) throw new HttpError(400, 'Use at most 20 tags');
  return clean;
}

function paging(query) {
  const whole = (value, fallback, max) => {
    const n = Number.parseInt(value, 10);
    return n > 0 ? Math.min(n, max) : fallback;
  };
  const limit = whole(query.limit, 50, 100);
  const page = whole(query.page, 1, 100000);
  return { limit, page, skip: (page - 1) * limit };
}

function notFound(req, res, next) {
  next(new HttpError(404, 'Not found'));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let { status, message } = err;
  if (err.name === 'MulterError') {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'The file is larger than 50 MB' : err.message;
  } else if (err.name === 'ValidationError') {
    status = 400;
  }
  if (!status || status >= 500) {
    console.error(`${req.method} ${req.path} failed:`, err);
    if (!(err instanceof HttpError)) message = 'Server error';
  }
  if (res.headersSent) return res.destroy();
  res.status(status || 500).json({ success: false, message });
}

module.exports = { HttpError, asyncHandler, str, bool, id, tags, paging, notFound, errorHandler };
