const http = require('http');
const { MongoMemoryServer } = require('mongodb-memory-server');

Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_SECRET: 'test-secret-test-secret-test-secret',
  ML_API_KEY: 'ml-test-key',
  CLIENT_URL: 'http://client.test',
  AUTH_RATE_LIMIT: '1000',
  JOB_RETRY_BASE_MS: '20',
  JOB_POLL_MS: '15',
  JOB_HEARTBEAT_MS: '20',
  JOB_LEASE_MS: '2000', // shorter ones expire when the machine is busy
  JOB_SWEEP_MS: '100',
  GOOGLE_CLIENT_ID: 'google-id',
  GOOGLE_CLIENT_SECRET: 'google-secret',
  GITHUB_CLIENT_ID: '',
  GITHUB_CLIENT_SECRET: '',
  STRIPE_SECRET_KEY: 'sk_test_x',
  STRIPE_WEBHOOK_SECRET: 'whsec_test',
  STRIPE_PREMIUM_PLAN_ID: 'price_premium',
  STRIPE_PREMIUM_YEARLY_PLAN_ID: 'price_premium_year',
  STRIPE_PRO_PLAN_ID: 'price_pro',
});

/** Stands in for the Python service. Replace `ml.ingest` etc. to script behaviour. */
const ml = {
  calls: [],
  reset() {
    ml.calls = [];
    ml.ingest = async (call) => [200, { type: call.body.includes('name="url"') ? 'url' : 'file', s3_path: null, chunks: 1 }];
    ml.purge = async () => [200, { deleted: true }];
    ml.query = async () => [200, { answer: 'none', sources: [] }];
    ml.preview = async () => [200, { type: 'url', title: 'T', description: '', image: '' }];
    ml.health = async () => [200, { status: 'healthy', answers_configured: true }];
    ml.stage = async () => [200, { stage: null }];
    ml.cover = async () => [404, {}];
    ml.summary = async () => [200, { summary: null }];
    ml.text = async () => [200, { text: 'extracted text' }];
    ml.file = async () => [200, 'original bytes'];
  },
  of: (kind) => ml.calls.filter((c) => c.kind === kind),
};
ml.reset();

const mlServer = http.createServer(async (req, res) => {
  const chunks = [];
  try {
    for await (const chunk of req) chunks.push(chunk);
  } catch {
    return;
  }
  const url = new URL(req.url, 'http://ml');
  const last = url.pathname.split('/').at(-1);
  const kind = req.method === 'DELETE' ? 'purge'
    : ['ingest', 'health', 'query', 'preview', 'summary', 'text', 'stage', 'cover'].includes(last) ? last : 'file';
  const body = Buffer.concat(chunks).toString('latin1');
  const call = { kind, body, url, key: req.headers['x-api-key'], aborted: false };
  call.generation = Number(url.searchParams.get('generation') || /name="generation"\r\n\r\n(\d+)/.exec(body)?.[1]);
  res.on('close', () => { if (!res.writableFinished) call.aborted = true; });
  ml.calls.push(call);
  const [status, data] = await ml[kind](call);
  if (res.destroyed) return;
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(typeof data === 'string' ? data : JSON.stringify(data));
});

let mongod;

exports.ml = ml;

exports.start = async () => {
  await new Promise((resolve) => { mlServer.listen(0, '127.0.0.1', resolve); });
  process.env.ML_API_URL = `http://127.0.0.1:${mlServer.address().port}`;
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
  process.env.MONGO_URI = mongod.getUri('test');
  await require('../../config/db')();
  return require('supertest')(require('../../app'));
};

exports.stop = async () => {
  await require('../../services/queue').stop();
  await require('mongoose').disconnect();
  mlServer.closeAllConnections();
  mlServer.close();
  await mongod.stop();
};

exports.until = async (check, what = 'condition') => {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => { setTimeout(resolve, 10); });
  }
  throw new Error(`Timed out waiting for ${what}`);
};

exports.gate = () => {
  let open;
  const opened = new Promise((resolve) => { open = resolve; });
  return { open, opened };
};

let counter = 0;
exports.newUser = async (request) => {
  counter += 1;
  const email = `user${counter}@example.com`;
  const { body } = await request.post('/api/auth/register').send({ email, password: 'password1', name: `User ${counter}` }).expect(201);
  const as = (method) => (url) => request[method](url).set('Authorization', `Bearer ${body.token}`);
  const { body: me } = await as('get')('/api/auth/me').expect(200);
  return { email, token: body.token, id: me.data._id, get: as('get'), post: as('post'), put: as('put'), delete: as('delete') };
};
