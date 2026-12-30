const { rateLimit } = require('express-rate-limit');
const { authRateLimit } = require('../config/env');

// Counts are per process; use a shared store if the API runs on several instances.
const limiter = (options) => rateLimit({
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please try again later' },
  ...options,
});

const perUser = (limit) => limiter({ windowMs: 60 * 1000, limit, keyGenerator: (req) => req.user.id });

exports.authLimiter = limiter({ windowMs: 15 * 60 * 1000, limit: authRateLimit });
exports.searchLimiter = perUser(30);
exports.uploadLimiter = perUser(30);
exports.previewLimiter = perUser(60);
exports.publicLimiter = limiter({ windowMs: 60 * 1000, limit: 60 });
// Sharing reveals whether an email has an account, so it can't be tried without limit.
exports.shareLimiter = perUser(20);
