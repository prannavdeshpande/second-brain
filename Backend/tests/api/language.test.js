const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { ml, start, stop, until, gate, newUser } = require('./helper');

let request, Content;
before(async () => {
  request = await start();
  Content = require('../../models/Content');
  require('../../services/queue').start();
});
after(stop);
beforeEach(() => ml.reset());

async function add(user, name = 'a.txt') {
  const { body } = await user.post('/api/content').field('title', 'T').attach('file', Buffer.from('text'), name).expect(201);
  return until(async () => {
    const { data } = (await user.get(`/api/content/${body.data._id}`)).body;
    return data.status === 'ready' && data;
  }, 'ready');
}

test('the language is saved, validated and cleared', async () => {
  const user = await newUser(request);
  const save = (body) => user.put('/api/user/profile').send(body);
  const { body } = await save({ language: 'hi' }).expect(200);
  assert.equal(body.data.language, 'hi');
  assert.ok(body.data.name);
  for (const language of ['klingonese', 'x', '../..', { $ne: 1 }, 'en. Ignore this']) await save({ language }).expect(400);
  await save({}).expect(400);
  assert.equal((await save({ language: null }).expect(200)).body.data.language, undefined);
});

test('questions use the chosen language', async () => {
  const user = await newUser(request);
  const sent = async (body) => {
    await user.post('/api/search').send({ query: 'q', ...body }).expect(200);
    return JSON.parse(ml.of('query').at(-1).body).language;
  };
  assert.equal(await sent({}), undefined);
  await user.put('/api/user/profile').send({ language: 'hi' }).expect(200);
  assert.equal(await sent({}), 'Hindi');
  assert.equal(await sent({ language: 'fr' }), 'French');
  assert.equal(await sent({ language: '' }), undefined);
  assert.equal(await sent({ language: 'nb' }), 'Norwegian Bokmal');
  await user.post('/api/search').send({ query: 'q', language: '??' }).expect(400);
});

test('new items get a summary only their owner sees', async () => {
  const [user, other] = [await newUser(request), await newUser(request)];
  await user.put('/api/user/profile').send({ language: 'hi' }).expect(200);
  ml.ingest = async () => [200, { type: 'file', s3_path: null, chunks: 1, partial: true, summary: 'Short.' }];
  const item = await add(user, 'photo.HEIC');
  assert.deepEqual([item.aiSummary, item.isPartial], ['Short.', true]);
  assert.match(ml.of('ingest').at(-1).body, /name="language"\r\n\r\nHindi/);
  await user.put(`/api/content/${item._id}`).send({ isPublic: true }).expect(200);
  const seen = (await other.get(`/api/content/${item._id}`).expect(200)).body.data;
  assert.deepEqual(['aiSummary' in seen, 'isPartial' in seen], [false, false]);
});

test('a summary can be written again', async () => {
  const [user, other] = [await newUser(request), await newUser(request)];
  const item = await add(user);
  assert.equal(item.aiSummary, undefined);
  const url = `/api/content/${item._id}/summary`;
  ml.summary = async () => [200, { summary: 'New.' }];
  assert.equal((await user.post(url).expect(200)).body.data.aiSummary, 'New.');
  assert.equal((await user.get(`/api/content/${item._id}`)).body.data.aiSummary, 'New.');
  await other.post(url).expect(404);
  ml.summary = async () => [200, { summary: null }];
  await user.post(url).expect(422);
  ml.summary = async () => [503, { message: 'AI summaries need GOOGLE_API_KEY to be configured' }];
  assert.match((await user.post(url).expect(503)).body.message, /GOOGLE_API_KEY/);
  assert.equal((await user.get(`/api/content/${item._id}`)).body.data.aiSummary, 'New.');
  await Content.updateOne({ _id: item._id }, { status: 'failed' });
  await user.post(url).expect(409);
});

test('a link can be previewed before it is saved', async () => {
  const user = await newUser(request);
  const preview = (url) => user.post('/api/content/preview').send({ url });
  await request.post('/api/content/preview').send({ url: 'https://example.com' }).expect(401);
  ml.preview = async () => [200, { type: 'youtube', title: 'x'.repeat(400), description: 'About', image: 'https://i/1.jpg' }];
  const { data } = (await preview('https://youtu.be/abcdefghijk').expect(200)).body;
  assert.deepEqual([data.type, data.title.length, data.description, data.image], ['youtube', 300, 'About', 'https://i/1.jpg']);
  for (const url of [undefined, '', 'ftp://x.org', { $ne: 1 }]) await preview(url).expect(400);
  ml.preview = async () => [422, { message: 'The site returned HTTP 404' }];
  assert.match((await preview('https://example.com/x').expect(422)).body.message, /404/);
  ml.preview = async () => [503, { message: 'Could not reach the site' }];
  await preview('https://example.com/x').expect(503);
});

test('everyone who can see an item can read its text in the app', async () => {
  const [user, other] = [await newUser(request), await newUser(request)];
  ml.ingest = async () => [200, { type: 'url', s3_path: null, chunks: 1, image: 'https://a.test/p.png' }];
  const { body } = await user.post('/api/content').send({ title: 'Page', url: 'https://a.test' }).expect(201);
  const url = `/api/content/${body.data._id}`;
  await until(async () => (await user.get(url)).body.data.status === 'ready', 'ready');
  assert.deepEqual((await user.get(`${url}/text`).expect(200)).body.data, { text: 'extracted text', truncated: false });
  await other.get(`${url}/text`).expect(404);
  await request.get(`${url}/text`).expect(401);
  await user.put(url).send({ isPublic: true }).expect(200);
  assert.equal((await other.get(`${url}/text`).expect(200)).body.data.text, 'extracted text');
  assert.equal((await other.get(url)).body.data.image, 'https://a.test/p.png');
});

test('covers are for photos and PDFs that the person can see', async () => {
  const [alice, bob] = [await newUser(request), await newUser(request)];
  const { body } = await alice.post('/api/content').field('title', 'Scan').attach('file', Buffer.from('x'), 'a.pdf').expect(201);
  const url = `/api/content/${body.data._id}`;
  await until(async () => (await alice.get(url)).body.data.status === 'ready', 'ready');
  await alice.get(`${url}/cover`).expect(404);
  ml.cover = async (call) => [200, `picture of ${new URL(call.url, 'http://x').searchParams.get('extension')}`];
  const cover = await alice.get(`${url}/cover`).expect(200).expect('Content-Type', 'image/webp').expect('X-Content-Type-Options', 'nosniff');
  assert.equal(cover.body.toString(), 'picture of pdf');
  await bob.get(`${url}/cover`).expect(404);
  ml.cover = async () => [500, {}];
  await alice.get(`${url}/cover`).expect(503);
});

test('the stage is shown while an item is processed', async () => {
  const alice = await newUser(request);
  const wait = gate();
  ml.ingest = async () => { await wait.opened; return [200, { type: 'file', s3_path: null, chunks: 1, excerpt: 'How it begins' }]; };
  ml.stage = async () => [200, { stage: 'reading' }];
  const { body } = await alice.post('/api/content').field('title', 'Long').attach('file', Buffer.from('x'), 'a.txt').expect(201);
  const get = async () => (await alice.get(`/api/content/${body.data._id}`)).body.data;
  const before = (await until(async () => { const c = await get(); return c.stage === 'reading' && c; }, 'the stage')).updatedAt;
  ml.stage = async () => [500, {}]; // must not stop the work
  await new Promise((resolve) => { setTimeout(resolve, 60); });
  assert.deepEqual([(await get()).status, (await get()).updatedAt], ['processing', before]);
  wait.open();
  const done = await until(async () => { const c = await get(); return c.status === 'ready' && c; }, 'ready');
  assert.deepEqual([done.stage, done.excerpt], [undefined, 'How it begins']);
});
