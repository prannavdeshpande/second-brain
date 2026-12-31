const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { ml, start, stop, until, newUser } = require('./helper');

let request, User, Subscription, stripeService, realStripe, fake;
before(async () => {
  request = await start();
  User = require('../../models/User');
  Subscription = require('../../models/Subscription');
  stripeService = require('../../services/stripe');
  realStripe = stripeService.getStripe();
  stripeService.getStripe = () => fake;
});
after(stop);
beforeEach(() => {
  ml.reset();
  const calls = [];
  fake = {
    calls,
    remote: {},
    webhooks: realStripe.webhooks,
    customers: {
      create: async (data, options) => { calls.push(['customer', data, options]); return { id: `cus_${data.metadata.userId}` }; },
      del: async (id) => { calls.push(['del', id]); },
    },
    checkout: { sessions: { create: async (data) => { calls.push(['checkout', data]); return { id: 'cs_1', url: 'https://stripe.test/cs_1' }; } } },
    billingPortal: { sessions: { create: async () => ({ url: 'https://stripe.test/portal' }) } },
    subscriptions: { retrieve: async (id) => fake.remote[id] },
  };
});

const register = (body) => request.post('/api/auth/register').send(body);
const login = (body) => request.post('/api/auth/login').send(body);

test('registration validates input and hides internals', async () => {
  await register({ email: 'a@b.co' }).expect(400);
  await register({ email: 'nope', password: 'password1' }).expect(400);
  await register({ email: 'a@b.co', password: 'short' }).expect(400);
  await register({ email: 'a@b.co', password: 'x'.repeat(73) }).expect(400);
  await register({ email: ' Case@Example.com ', password: 'password1', name: 'Case' }).expect(201);
  await register({ email: 'case@example.com', password: 'password1' }).expect(409);
  const { body } = await login({ email: 'CASE@example.com', password: 'password1' }).expect(200);
  const me = await request.get('/api/auth/me').set('Authorization', `Bearer ${body.token}`).expect(200);
  assert.equal(me.body.data.name, 'Case');
  assert.equal(me.body.data.plan, 'free');
  assert.equal(me.body.data.contentLimit, 50);
  assert.equal(me.body.data.hasPassword, true);
  const renamed = await request.put('/api/user/profile').set('Authorization', `Bearer ${body.token}`).send({ name: 'New' }).expect(200);
  assert.deepEqual(Object.keys(renamed.body.data), Object.keys(me.body.data));
  const { signToken } = require('../../middleware/authMiddleware');
  const social = signToken(await User.create({ email: 'social@example.com', googleId: 'g-social' }));
  const { body: profile } = await request.get('/api/auth/me').set('Authorization', `Bearer ${social}`).expect(200);
  assert.deepEqual([profile.data.hasPassword, profile.data.providers], [false, ['google']]);
  assert.equal('password' in me.body.data || 'tokenVersion' in me.body.data, false);
});

test('login rejects wrong passwords, query objects and password-less accounts', async () => {
  const user = await newUser(request);
  await login({ email: user.email, password: 'wrong-password' }).expect(401);
  await login({ email: 'missing@example.com', password: 'password1' }).expect(401);
  await login({ email: { $ne: null }, password: 'password1' }).expect(400);
  await login({ email: user.email, password: { $ne: null } }).expect(401);
  await User.create({ email: 'oauth@example.com', googleId: 'g-pwless' });
  await login({ email: 'oauth@example.com', password: 'password1' }).expect(401);
});

test('rejects bad, unsigned and orphaned tokens', async () => {
  const user = await newUser(request);
  const me = (token) => request.get('/api/auth/me').set('Authorization', `Bearer ${token}`);
  await request.get('/api/auth/me').expect(401);
  await me('nonsense').expect(401);
  await me(jwt.sign({ id: user.id }, 'some-other-secret')).expect(401);
  await me(jwt.sign({ id: user.id }, '', { algorithm: 'none' })).expect(401);
  await User.deleteOne({ _id: user.id });
  await me(user.token).expect(401);
});

test('changing the password ends other sessions', async () => {
  const user = await newUser(request);
  await user.put('/api/auth/password').send({ currentPassword: 'wrong', newPassword: 'password2' }).expect(403);
  const { body } = await user.put('/api/auth/password').send({ currentPassword: 'password1', newPassword: 'password2' }).expect(200);
  await user.get('/api/auth/me').expect(401);
  await request.get('/api/auth/me').set('Authorization', `Bearer ${body.token}`).expect(200);
  await login({ email: user.email, password: 'password2' }).expect(200);
  await request.post('/api/auth/logout-all').set('Authorization', `Bearer ${body.token}`).expect(200);
  await request.get('/api/auth/me').set('Authorization', `Bearer ${body.token}`).expect(401);
});

test('provider accounts are matched safely', async () => {
  const { resolveUser } = require('../../config/passport');
  const { user: created } = await resolveUser('google', { id: 'g1', email: 'p@example.com', name: 'P' });
  assert.equal((await resolveUser('google', { id: 'g1', email: 'changed@example.com' })).user.id, created.id);
  assert.equal((await resolveUser('github', { id: 'h1', email: 'p@example.com' })).user.id, created.id);
  assert.equal((await resolveUser('google', { id: 'g2', email: 'p@example.com' })).error, 'account_exists');
  assert.equal((await resolveUser('github', { id: 'h2' })).error, 'email_unverified');
  const victim = await newUser(request);
  assert.equal((await resolveUser('google', { id: 'g3', email: victim.email })).error, 'account_exists');
});

test('OAuth requires the state set in the same browser', async () => {
  assert.equal((await request.get('/api/auth/github').expect(302)).headers.location, 'http://client.test/login?error=not_configured');
  assert.deepEqual((await request.get('/api/auth/providers').expect(200)).body.data, { google: true, github: false });
  const begin = await request.get('/api/auth/google').expect(302);
  const target = new URL(begin.headers.location);
  assert.equal(target.searchParams.get('redirect_uri'), 'http://localhost:5001/api/auth/google/callback');
  assert.ok(target.searchParams.get('state').length >= 32);
  assert.match(begin.headers['set-cookie'][0], /HttpOnly/);
  const forged = await request.get('/api/auth/google/callback?code=x&state=forged').expect(302);
  assert.equal(forged.headers.location, 'http://client.test/login?error=login_expired');
});

test('checkout creates one customer and only returns to our site', async () => {
  const user = await newUser(request);
  const checkout = (body) => user.post('/api/billing/create-checkout-session').send(body);
  await checkout({ plan: 'constructor' }).expect(400);
  await checkout({ plan: 'premium', successUrl: 'https://evil.test' }).expect(400);
  await checkout({ plan: 'premium', successUrl: 'http://client.test.evil.test' }).expect(400);
  const { body } = await checkout({ plan: 'premium', period: 'yearly' }).expect(200);
  assert.equal(body.url, 'https://stripe.test/cs_1');
  assert.equal(fake.calls.filter(([kind]) => kind === 'customer').length, 1);
  assert.equal(fake.calls.at(-1)[1].line_items[0].price, 'price_premium_year');
  await user.post('/api/billing/customer-portal').send({}).expect(200);
});

const sendEvent = (type, object, secret = 'whsec_test') => {
  const payload = JSON.stringify({ id: 'evt', object: 'event', type, data: { object } });
  return request.post('/api/billing/webhook').set('Content-Type', 'application/json')
    .set('Stripe-Signature', realStripe.webhooks.generateTestHeaderString({ payload, secret })).send(payload);
};

test('webhooks follow the state in Stripe, whatever the event order', async () => {
  const user = await newUser(request);
  await user.post('/api/billing/create-checkout-session').send({ plan: 'premium' }).expect(200);
  const remote = (id, status, price, end) => ({
    id, status, customer: `cus_${user.id}`, items: { data: [{ price: { id: price }, current_period_end: end }] },
  });
  const plan = async () => (await user.get('/api/user/profile')).body.data.plan;

  await sendEvent('customer.subscription.updated', { id: 'sub_1' }, 'whsec_wrong').expect(400);
  fake.remote.sub_1 = remote('sub_1', 'active', 'price_premium', 1900000000);
  await sendEvent('checkout.session.completed', { subscription: 'sub_1' }).expect(200);
  assert.equal(await plan(), 'premium');
  assert.equal((await Subscription.findOne({ user: user.id })).currentPeriodEnd.getTime(), 1900000000000);
  await user.post('/api/billing/create-checkout-session').send({ plan: 'pro' }).expect(409);

  fake.remote.sub_1 = remote('sub_1', 'canceled', 'price_premium', 1900000000);
  await sendEvent('customer.subscription.updated', { id: 'sub_1', status: 'active' }).expect(200);
  assert.equal(await plan(), 'free');

  fake.remote.sub_2 = remote('sub_2', 'trialing', 'price_pro', 1900000000);
  await sendEvent('customer.subscription.created', { id: 'sub_2' }).expect(200);
  await sendEvent('customer.subscription.deleted', { id: 'sub_1' }).expect(200);
  assert.equal(await plan(), 'pro');

  fake.remote.sub_2 = remote('sub_2', 'active', 'price_unknown', 1900000000);
  await sendEvent('customer.subscription.updated', { id: 'sub_2' }).expect(500); // Stripe will retry
  await sendEvent('invoice.paid', {}).expect(200);
});

test('webhooks are refused when no signing secret is configured', async () => {
  const { stripe } = require('../../config/env');
  const { webhookSecret } = stripe;
  stripe.webhookSecret = '';
  try {
    await sendEvent('invoice.paid', {}, 'x').expect(503);
  } finally {
    stripe.webhookSecret = webhookSecret;
  }
});

test('Stripe outages are reported and do not crash the server', async () => {
  const user = await newUser(request);
  fake.customers.create = async () => { throw new Error('secret detail'); };
  const { body } = await user.post('/api/billing/create-checkout-session').send({ plan: 'premium' }).expect(500);
  assert.equal(body.message, 'Server error');
  await request.get('/health').expect(200);
});

test('deleting an account cancels billing first, then removes the data', async () => {
  const Content = require('../../models/Content');
  const user = await newUser(request);
  await user.post('/api/content').send({ title: 'x', url: 'https://a.test' }).expect(201);
  await user.post('/api/billing/create-checkout-session').send({ plan: 'premium' }).expect(200);
  await user.delete('/api/user').send({ password: 'wrong' }).expect(403);

  const { del } = fake.customers;
  fake.customers.del = async () => { throw new Error('down'); };
  await user.delete('/api/user').send({ password: 'password1' }).expect(502);
  await user.get('/api/auth/me').expect(200);

  fake.customers.del = del;
  await user.delete('/api/user').send({ password: 'password1' }).expect(200);
  assert.deepEqual(fake.calls.at(-1), ['del', `cus_${user.id}`]);
  await user.get('/api/auth/me').expect(401);
  require('../../services/queue').start();
  await until(async () => !await Content.exists({ user: user.id }), 'content removal');
  assert.equal(ml.of('purge').length, 1);
});

test('migration converts older records and can run twice', async () => {
  const { db } = require('mongoose').connection;
  const { up } = require('../../migrations/001-owned-content-and-providers');
  const { insertedId: owner } = await db.collection('users').insertOne({ email: 'Old@Example.com', authProvider: 'google', providerId: 'g-old' });
  await db.collection('users').insertOne({ email: 'Dup@example.com' });
  await db.collection('users').insertOne({ email: 'dup@example.com' });
  const { insertedId } = await db.collection('contents').insertOne({ user: owner, title: 'Old', source: 'https://a.test', contentType: 'url' });
  await up({ db });
  await up({ db });
  const user = await User.findById(owner);
  assert.deepEqual([user.email, user.googleId], ['old@example.com', 'g-old']);
  assert.equal(await db.collection('users').countDocuments({ email: 'Dup@example.com' }), 1);
  const content = await require('../../models/Content').findById(insertedId);
  assert.deepEqual([content.status, content.generation], ['failed', 0]);
});

test('unknown routes and malformed JSON get JSON errors', async () => {
  assert.equal((await request.get('/api/nope').expect(404)).body.success, false);
  assert.equal((await login('{bad').set('Content-Type', 'application/json').expect(400)).body.success, false);
});

test('API.md documents every route, and no others', () => {
  const routes = new Set();
  const walk = (stack, prefix) => stack.forEach((layer) => {
    if (layer.route) {
      for (const method of Object.keys(layer.route.methods)) {
        routes.add(`${method.toUpperCase()} ${(prefix + layer.route.path).replace(/(.)\/$/, '$1')}`);
      }
    } else if (layer.handle.stack) {
      const [, mount] = /^\/\^(.*?)\\\/\?\(\?=/.exec(String(layer.regexp)) || [];
      walk(layer.handle.stack, (mount || '').replaceAll('\\/', '/'));
    }
  });
  walk(require('../../app')._router.stack, '');
  const text = require('fs').readFileSync(require('path').join(__dirname, '../../API.md'), 'utf8');
  const documented = new Set(text.match(/\b(GET|POST|PUT|DELETE) \/[\w/:-]*/g));
  assert.ok(routes.size > 30);
  assert.deepEqual([...documented].sort(), [...routes].sort());
});
