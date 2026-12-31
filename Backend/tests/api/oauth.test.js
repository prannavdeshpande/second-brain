// The whole sign-in with Google and GitHub, through the real libraries, against stand-ins for both.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { start, stop } = require('./helper');

process.env.GITHUB_CLIENT_ID = ' github-id ';
process.env.GITHUB_CLIENT_SECRET = 'github-secret';

let request;
let provider;
let answers;
let exchanged;
before(async () => {
  request = await start();
  provider = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    if (req.url.startsWith('/token')) exchanged.push(new URLSearchParams(body));
    const [status, data] = answers[req.url.split('?')[0]] ?? [404, {}];
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
  });
  await new Promise((resolve) => { provider.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${provider.address().port}`;
  for (const name of ['google', 'github']) {
    const strategy = require('passport')._strategy(name);
    strategy._oauth2._accessTokenUrl = `${base}/token`;
    strategy._userProfileURL = `${base}/user`;
    strategy._userEmailURL = `${base}/user/emails`;
  }
});
after(async () => {
  provider.close();
  await stop();
});

async function signIn(name) {
  exchanged = [];
  const begin = await request.get(`/api/auth/${name}`).expect(302);
  const state = new URL(begin.headers.location).searchParams.get('state');
  const done = await request.get(`/api/auth/${name}/callback?code=abc&state=${state}`)
    .set('Cookie', begin.headers['set-cookie'][0].split(';')[0]).expect(302);
  return done.headers.location;
}

const TOKEN = [200, { access_token: 't', token_type: 'bearer' }];
const google = (extra) => ({ '/token': TOKEN, '/user': [200, { sub: 'g1', name: 'Ada', email: 'ada@example.com', email_verified: true, ...extra }] });

test('signs in with Google and creates the account once', async () => {
  answers = google();
  for (let i = 0; i < 2; i += 1) {
    const [page, token] = (await signIn('google')).split('#token=');
    assert.equal(page, 'http://client.test/auth/callback');
    const { data } = (await request.get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(200)).body;
    assert.deepEqual([data.email, data.name, data.providers], ['ada@example.com', 'Ada', ['google']]);
  }
  assert.equal(await require('../../models/User').countDocuments({ email: 'ada@example.com' }), 1);
  assert.equal(exchanged[0].get('redirect_uri'), 'http://localhost:5001/api/auth/google/callback');
});

test('signs in with GitHub, using the verified main address', async () => {
  answers = {
    '/token': TOKEN,
    '/user': [200, { id: 7, login: 'grace', name: null, avatar_url: 'https://a.test/g.png' }],
    '/user/emails': [200, [{ email: 'no@example.com', verified: false }, { email: 'other@example.com', verified: true, primary: false }, { email: 'grace@example.com', verified: true, primary: true }]],
  };
  const token = (await signIn('github')).split('#token=')[1];
  const { data } = (await request.get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(200)).body;
  assert.deepEqual([data.email, data.name, data.providers], ['grace@example.com', 'grace', ['github']]);
  assert.equal(exchanged[0].get('client_id'), 'github-id'); // without the spaces from .env
});

test('failed sign-ins go back to the login page with a reason', async (t) => {
  t.mock.method(console, 'error', () => {});
  answers = google({ sub: 'g2', email: 'new@example.com', email_verified: false });
  assert.equal(await signIn('google'), 'http://client.test/login?error=email_unverified');
  answers = { '/token': [401, { error: 'invalid_client' }] };
  assert.equal(await signIn('google'), 'http://client.test/login?error=login_failed');
  const begin = await request.get('/api/auth/google').expect(302);
  const state = new URL(begin.headers.location).searchParams.get('state');
  const denied = await request.get(`/api/auth/google/callback?error=access_denied&state=${state}`).expect(302);
  assert.equal(denied.headers.location, 'http://client.test/login?error=login_failed');
});
