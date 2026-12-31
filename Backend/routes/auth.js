const express = require('express');
const passport = require('passport');
const { register, login, changePassword, logoutAll } = require('../controllers/authController');
const { getProfile } = require('../controllers/userController');
const { protect, signToken } = require('../middleware/authMiddleware');
const { authLimiter } = require('../middleware/rateLimit');
const { configured } = require('../config/passport');
const { clientUrl } = require('../config/env');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.post('/register', authLimiter, asyncHandler(register));
router.post('/login', authLimiter, asyncHandler(login));
router.get('/me', protect, asyncHandler(getProfile));
router.put('/password', authLimiter, protect, asyncHandler(changePassword));
router.post('/logout-all', protect, asyncHandler(logoutAll));

/** Which buttons the login page should offer. */
router.get('/providers', (req, res) => res.json({ success: true, data: configured }));

for (const provider of ['google', 'github']) {
  // The browser is here as a page, so it goes back to one rather than seeing JSON.
  const requireConfigured = (req, res, next) => (
    configured[provider] ? next() : res.redirect(`${clientUrl}/login?error=not_configured`)
  );
  router.get(`/${provider}`, requireConfigured, passport.authenticate(provider, { session: false }));
  router.get(`/${provider}/callback`, requireConfigured, (req, res, next) => {
    passport.authenticate(provider, { session: false }, (error, user, info) => {
      if (error) console.error(`${provider} login failed:`, error);
      if (user) {
        // In the fragment, so the token stays out of server logs and Referer headers.
        return res.redirect(`${clientUrl}/auth/callback#token=${signToken(user)}`);
      }
      const known = ['email_unverified', 'account_exists', 'login_expired'];
      const reason = known.includes(info?.message) ? info.message : 'login_failed';
      return res.redirect(`${clientUrl}/login?error=${reason}`);
    })(req, res, next);
  });
}

module.exports = router;
