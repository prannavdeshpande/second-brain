// Runs the real API, worker, ML service and MongoDB together, on temporary ports and data.
// Needs the Python environment from the README. The first run downloads the embedding model.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { existsSync, mkdtempSync, rmSync } = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { MongoMemoryServer } = require('mongodb-memory-server');

const backend = path.join(__dirname, '../..');
const python = process.env.PYTHON
  || ['.venv/bin/python', '.venv/Scripts/python.exe'].map((p) => path.join(backend, p)).find(existsSync)
  || 'python3';
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const services = [];
let mongod;
let dir;
let api;

const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer().once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

function run(name, command, args, env) {
  const child = spawn(command, args, { cwd: backend, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const service = { name, child, log: '' };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => { service.log += data; });
  child.on('error', (error) => { service.failed = true; service.log += error.message; });
  services.push(service);
  return service;
}

async function healthy(service, url) {
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (service.failed || service.child.exitCode !== null) break;
    if (await fetch(`${url}/health`).then((r) => r.ok, () => false)) return;
    await sleep(100);
  }
  throw new Error(`${service.name} did not start:\n${service.log}`);
}

before(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'second-brain-e2e-'));
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
  const [apiPort, mlPort] = [await freePort(), await freePort()];
  api = `http://127.0.0.1:${apiPort}`;
  const ml = `http://127.0.0.1:${mlPort}`;
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    MONGO_URI: mongod.getUri('e2e'),
    JWT_SECRET: 'e2e-secret-e2e-secret-e2e-secret-e2e',
    ML_API_KEY: 'e2e-key',
    PORT: String(apiPort),
    ML_API_URL: ml,
    ML_HOST: '127.0.0.1',
    ML_PORT: String(mlPort),
    CHROMA_DIR: path.join(dir, 'chroma'),
    LOCAL_STORAGE_DIR: path.join(dir, 'files'),
    RUN_WORKER: 'true',
    // Set but empty, so values in a developer's .env never reach real services.
    GOOGLE_API_KEY: '',
    RAPIDAPI_KEY: '',
    S3_BUCKET_NAME: '',
    STRIPE_SECRET_KEY: '',
  };
  await Promise.all([
    healthy(run('ML service', python, ['main.py'], env), ml),
    healthy(run('API', process.execPath, ['server.js'], env), api),
  ]);
});

after(async () => {
  await Promise.all(services.map(({ child, failed }) => {
    if (failed || child.exitCode !== null) return null;
    const closed = new Promise((resolve) => { child.once('close', resolve); });
    child.kill();
    return closed;
  }));
  await mongod?.stop();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

async function request(token, method, url, body) {
  const form = body instanceof FormData;
  const response = await fetch(api + url, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && !form && { 'Content-Type': 'application/json' }),
    },
    body: body && !form ? JSON.stringify(body) : body,
  });
  const text = await response.text();
  let json;
  try { json = JSON.parse(text); } catch { /* a downloaded file */ }
  return { status: response.status, text, json };
}

const register = async (email) => {
  const { status, json } = await request(null, 'POST', '/api/auth/register', { email, password: 'password1' });
  assert.equal(status, 201);
  return json.token;
};

const upload = async (token, name, text) => {
  const form = new FormData();
  form.append('file', new Blob([text]), name);
  form.append('title', name);
  const { status, json } = await request(token, 'POST', '/api/content', form);
  assert.equal(status, 201);
  assert.equal(json.data.status, 'queued');
  return json.data._id;
};

const settled = async (token, id) => {
  const deadline = Date.now() + 120000; // the first item waits for the model download
  while (Date.now() < deadline) {
    const { data } = (await request(token, 'GET', `/api/content/${id}`)).json;
    if (['ready', 'failed'].includes(data.status)) return data;
    await sleep(100);
  }
  throw new Error(`Not processed in time:\n${services.map((s) => s.log).join('\n')}`);
};

test('upload, index, search, share and delete through the real services', async () => {
  const [ada, bob] = [await register('ada@example.com'), await register('bob@example.com')];
  const question = { query: 'How do plants make energy?' };
  const text = 'Photosynthesis converts sunlight into chemical energy inside chloroplasts.';
  const id = await upload(ada, 'plants.md', text);
  const item = `/api/content/${id}`;

  const indexed = await settled(ada, id);
  assert.equal(indexed.status, 'ready', indexed.error);
  assert.equal((await request(ada, 'GET', `${item}/download`)).text, text);

  // Passages were found, so the API goes on to the AI provider, which has no key here.
  const search = await request(ada, 'POST', '/api/search', question);
  assert.equal(search.status, 503);
  assert.match(search.json.message, /GOOGLE_API_KEY/);

  assert.equal((await request(bob, 'GET', item)).status, 404);
  assert.equal((await request(ada, 'POST', `${item}/share`, { email: 'bob@example.com' })).status, 200);
  assert.equal((await request(bob, 'GET', item)).status, 200);
  const other = await request(bob, 'POST', '/api/search', question);
  assert.equal(other.status, 200);
  assert.deepEqual(other.json.data.sources, []);

  assert.equal((await request(ada, 'DELETE', item)).status, 200);
  assert.equal((await request(bob, 'GET', item)).status, 404);
  const gone = await request(ada, 'POST', '/api/search', question);
  assert.equal(gone.status, 200);
  assert.deepEqual(gone.json.data.sources, []);
});

test('a damaged file fails with a reason', async () => {
  const token = await register('cleo@example.com');
  const item = await settled(token, await upload(token, 'broken.pdf', 'not a pdf'));
  assert.equal(item.status, 'failed');
  assert.ok(item.error);
});
