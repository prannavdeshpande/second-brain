require('dotenv').config({ quiet: true });

const env = process.env;
const number = (name, fallback) => {
  if (env[name] === undefined || env[name] === '') return fallback;
  const value = Number(env[name]);
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a positive number`);
  return value;
};

const text = (name) => env[name]?.trim() || undefined; // a pasted value often has a space around it

const problems = [];
for (const name of ['MONGO_URI', 'JWT_SECRET', 'ML_API_KEY']) {
  if (!env[name]) problems.push(`${name} is not set`);
}
if (env.JWT_SECRET && env.JWT_SECRET.length < 32) {
  problems.push('JWT_SECRET must be at least 32 characters (try: openssl rand -hex 32)');
}
if (problems.length) {
  throw new Error(`Invalid configuration:\n- ${problems.join('\n- ')}\nSee Backend/.env.example`);
}

const port = number('PORT', 5001);

module.exports = {
  port,
  production: env.NODE_ENV === 'production',
  mongoUri: env.MONGO_URI,
  jwtSecret: env.JWT_SECRET,
  clientUrl: (env.CLIENT_URL || 'http://localhost:8080').replace(/\/+$/, ''),
  apiUrl: (env.API_URL || `http://localhost:${port}`).replace(/\/+$/, ''),
  trustProxy: number('TRUST_PROXY', 0),
  authRateLimit: number('AUTH_RATE_LIMIT', 20),
  ml: {
    url: env.ML_API_URL || 'http://localhost:8000',
    key: env.ML_API_KEY,
    ingestTimeoutMs: number('ML_INGEST_TIMEOUT_MS', 15 * 60 * 1000),
  },
  worker: {
    enabled: env.RUN_WORKER !== 'false',
    concurrency: number('WORKER_CONCURRENCY', 2),
    maxAttempts: number('JOB_MAX_ATTEMPTS', 3),
    retryBaseMs: number('JOB_RETRY_BASE_MS', 5000),
    leaseMs: number('JOB_LEASE_MS', 60000),
    heartbeatMs: number('JOB_HEARTBEAT_MS', 2000),
    pollMs: number('JOB_POLL_MS', 1000),
    sweepMs: number('JOB_SWEEP_MS', 60000),
  },
  google: { id: text('GOOGLE_CLIENT_ID'), secret: text('GOOGLE_CLIENT_SECRET') },
  github: { id: text('GITHUB_CLIENT_ID'), secret: text('GITHUB_CLIENT_SECRET') },
  stripe: {
    secretKey: env.STRIPE_SECRET_KEY,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
    prices: {
      premium: { monthly: env.STRIPE_PREMIUM_PLAN_ID, yearly: env.STRIPE_PREMIUM_YEARLY_PLAN_ID },
      pro: { monthly: env.STRIPE_PRO_PLAN_ID, yearly: env.STRIPE_PRO_YEARLY_PLAN_ID },
    },
  },
};
