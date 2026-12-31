const crypto = require('crypto');
const { Strategy: GoogleStrategy } = require('passport-google-oauth20');
const { Strategy: GitHubStrategy } = require('passport-github2');
const User = require('../models/User');
const { google, github, apiUrl, production } = require('./env');

const COOKIE = 'oauth_state';
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: production, path: '/api/auth' };

/** Ties the callback to the browser that began the login, without server sessions. */
const store = {
  store(req, meta, cb) {
    const state = crypto.randomBytes(24).toString('hex');
    req.res.cookie(COOKIE, state, { ...cookieOptions, maxAge: 10 * 60 * 1000 });
    cb(null, state);
  },
  verify(req, state, cb) {
    const match = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]+)`).exec(req.headers.cookie || '');
    req.res.clearCookie(COOKIE, cookieOptions);
    if (match && match[1] === state) cb(null, true);
    else cb(null, false, { message: 'login_expired' });
  },
};

/**
 * Find or create the user for a provider login. An existing password account is
 * never linked by email alone: we don't verify emails at sign-up, so whoever
 * created it may not own the address.
 */
async function resolveUser(provider, { id, email, name, avatar }) {
  const field = `${provider}Id`;
  const known = await User.findOne({ [field]: id });
  if (known) return { user: known };
  if (!email) return { error: 'email_unverified' };

  const existing = await User.findOne({ email });
  if (!existing) return { user: await User.create({ [field]: id, email, name: name || undefined, avatar }) };
  if (existing[field] || !(existing.googleId || existing.githubId)) return { error: 'account_exists' };
  existing[field] = id;
  return { user: await existing.save() };
}

const verify = (provider) => async (accessToken, refreshToken, profile, done) => {
  try {
    const verified = (profile.emails || []).filter((e) => e.verified === true || e.verified === 'true');
    const { user, error } = await resolveUser(provider, {
      id: String(profile.id),
      email: (verified.find((e) => e.primary) || verified[0])?.value,
      name: profile.displayName || profile.username,
      avatar: profile.photos?.[0]?.value,
    });
    done(null, user || false, { message: error });
  } catch (error) {
    done(error);
  }
};

const configured = { google: Boolean(google.id && google.secret), github: Boolean(github.id && github.secret) };

const callbackUrl = (provider) => `${apiUrl}/api/auth/${provider}/callback`;

/** For the start of the server log: the address must be registered with the provider exactly like this. */
const describe = () => Object.entries(configured).map(([provider, on]) => (on
  ? `${provider} login is on. Callback URL to register: ${callbackUrl(provider)}`
  : `${provider} login is off. Set ${provider.toUpperCase()}_CLIENT_ID and ${provider.toUpperCase()}_CLIENT_SECRET to use it`));

function setup(passport) {
  if (configured.google) {
    passport.use(new GoogleStrategy({
      clientID: google.id,
      clientSecret: google.secret,
      callbackURL: callbackUrl('google'),
      scope: ['profile', 'email'],
      store,
    }, verify('google')));
  }
  if (configured.github) {
    passport.use(new GitHubStrategy({
      clientID: github.id,
      clientSecret: github.secret,
      callbackURL: callbackUrl('github'),
      scope: ['user:email'],
      allRawEmails: true, // includes whether each address is verified
      store,
    }, verify('github')));
  }
}

module.exports = { setup, configured, describe, resolveUser };
