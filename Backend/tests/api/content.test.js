const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { ml, start, stop, until, newUser } = require('./helper');

// The worker isn't running here; items are made ready directly.
let request, alice, bob, Content, uploads;
before(async () => {
  request = await start();
  Content = require('../../models/Content');
  uploads = require('../../services/uploads');
});
after(stop);
beforeEach(async () => {
  ml.reset();
  alice = await newUser(request);
  bob = await newUser(request);
});

const add = async (user, fields = {}, ready = true) => {
  const { body } = await user.post('/api/content').send({ title: 'Item', url: 'https://example.com', ...fields }).expect(201);
  if (ready) await Content.updateOne({ _id: body.data._id }, { status: 'ready' });
  return body.data;
};
const staged = async () => (await uploads.olderThan(new Date(Date.now() + 1000)).toArray()).length;

test('rejects bad uploads and leaves no files behind', async () => {
  const count = await staged();
  const file = Buffer.from('x');
  await alice.post('/api/content').send({ title: 'x' }).expect(400);
  await alice.post('/api/content').send({ title: 'x', url: 'file:///etc/passwd' }).expect(400);
  await alice.post('/api/content').send({ title: { $gt: '' }, url: 'https://a.test' }).expect(400);
  await alice.post('/api/content').attach('file', file, 'a.txt').expect(400); // no title
  await alice.post('/api/content').field('title', 'x').field('url', 'https://a.test').attach('file', file, 'a.txt').expect(400);
  await alice.post('/api/content').field('title', 'x').attach('file', file, 'a.exe').expect(415);
  await alice.post('/api/content').field('title', 'x').attach('file', Buffer.alloc(51 * 1024 * 1024), 'a.txt').expect(413);
  assert.equal(await staged(), count);
  assert.equal(await Content.countDocuments({ user: alice.id }), 0);
});

test('edits only the allowed fields', async () => {
  const item = await add(alice);
  await alice.put(`/api/content/${item._id}`).send({
    title: 'New', tags: 'a, b, a,', isFavorite: true, user: bob.id, status: 'failed', s3Path: 's3://x', sharedWith: [bob.id],
  }).expect(200);
  const saved = await Content.findById(item._id);
  assert.equal(saved.title, 'New');
  assert.deepEqual([...saved.tags], ['a', 'b']);
  assert.equal(String(saved.user), alice.id);
  assert.equal(saved.status, 'ready');
  assert.equal(saved.s3Path, undefined);
  assert.equal(saved.sharedWith.length, 0);
  await alice.put(`/api/content/${item._id}`).send({ title: '' }).expect(400);
  await alice.put(`/api/content/${item._id}`).send({ user: bob.id }).expect(400);
});

test("other people's content is not reachable", async () => {
  const { _id } = await add(alice);
  await bob.get(`/api/content/${_id}`).expect(404);
  await bob.put(`/api/content/${_id}`).send({ title: 'x' }).expect(404);
  await bob.delete(`/api/content/${_id}`).expect(404);
  await bob.post(`/api/content/${_id}/cancel`).expect(404);
  await bob.post(`/api/content/${_id}/retry`).expect(404);
  await bob.post(`/api/content/${_id}/share`).send({ email: bob.email }).expect(404);
  await bob.get(`/api/content/${_id}/download`).expect(404);
  await bob.get(`/api/content/${_id}/share`).expect(404);
  await bob.get('/api/content/not-an-id').expect(400);
});

test('sharing, unsharing and public listing hide private details', async () => {
  const item = await add(alice, { isPublic: true });
  await alice.post(`/api/content/${item._id}/share`).send({ email: bob.email.toUpperCase() }).expect(200);
  await alice.post(`/api/content/${item._id}/share`).send({ email: bob.email }).expect(400);
  assert.deepEqual((await alice.get(`/api/content/${item._id}/share`).expect(200)).body.data, [{ _id: bob.id, email: bob.email }]);
  await bob.get(`/api/content/${item._id}/share`).expect(404);
  for (const list of ['shared', 'public']) {
    const { body } = await bob.get(`/api/content/${list}`).expect(200);
    const seen = body.data.find((c) => c._id === item._id);
    assert.equal(seen.isOwner, false);
    assert.match(seen.owner.name, /^User/);
    assert.equal('sharedWith' in seen, false);
    assert.equal(JSON.stringify(seen).includes(alice.email), false);
  }
  await bob.put(`/api/content/${item._id}`).send({ title: 'x' }).expect(404);
  await alice.delete(`/api/content/${item._id}/share/${bob.id}`).expect(200);
  assert.equal((await bob.get('/api/content/shared')).body.total, 0);
});

test('sharing cannot be used to test many emails for accounts', async () => {
  const { _id } = await add(alice);
  const share = (n) => alice.post(`/api/content/${_id}/share`).send({ email: `nobody${n}@example.com` });
  for (let n = 0; n < 20; n += 1) await share(n).expect(404);
  const blocked = await share(20).expect(429);
  assert.ok(Number(blocked.headers['retry-after']) > 0);
  assert.match(blocked.headers['access-control-expose-headers'], /Retry-After/);
});

test('content whose owner has gone does not break the public list', async () => {
  const item = await add(alice, { isPublic: true });
  await require('../../models/User').deleteOne({ _id: alice.id });
  const { body } = await bob.get('/api/content/public').expect(200);
  assert.equal(body.data.find((c) => c._id === item._id).owner, undefined);
  await bob.get(`/api/content/${item._id}`).expect(404);
  await Content.deleteOne({ _id: item._id });
});

test('an upload that outlives its account is removed', async () => {
  const User = require('../../models/User');
  const { create } = Content;
  // The account goes after the request was authorised, just before the item is saved.
  Content.create = async (data) => { await User.deleteOne({ _id: alice.id }); return create.call(Content, data); };
  try {
    await alice.post('/api/content').send({ title: 'late', url: 'https://a.test', isPublic: true }).expect(401);
  } finally {
    Content.create = create;
  }
  assert.equal((await Content.findOne({ user: alice.id })).status, 'deleting');
});

test('lists with filters and pages', async () => {
  const folder = (await alice.post('/api/folders').send({ name: 'Work' }).expect(201)).body.data;
  assert.equal((await add(alice, { title: 'C++ (notes)', tags: ['code'] })).folder, null);
  await add(alice, { title: 'Recipe', description: 'soup', folder: folder._id });
  await add(bob, { title: 'Recipe' });
  assert.equal((await alice.put(`/api/folders/${folder._id}`).send({ name: 'Home' }).expect(200)).body.data.itemCount, 1);
  const titles = async (query) => (await alice.get(`/api/content?${query}`).expect(200)).body.data.map((c) => c.title);
  assert.deepEqual(await titles(''), ['Recipe', 'C++ (notes)']);
  assert.deepEqual(await titles(`q=${encodeURIComponent('C++ (')}`), ['C++ (notes)']);
  assert.deepEqual(await titles('q=SOUP'), ['Recipe']);
  assert.deepEqual(await titles('tag=code'), ['C++ (notes)']);
  assert.deepEqual(await titles(`folder=${folder._id}`), ['Recipe']);
  assert.deepEqual(await titles('folder=none'), ['C++ (notes)']);
  assert.deepEqual(await titles('limit=1&page=2'), ['C++ (notes)']);
  await alice.get('/api/content?tag[$ne]=x').expect(400);
});

test('folders belong to one user and keep their content when deleted', async () => {
  const folder = (await alice.post('/api/folders').send({ name: 'Work' })).body.data;
  await alice.post('/api/folders').send({ name: 'Work' }).expect(409);
  await bob.post('/api/content').send({ title: 'x', url: 'https://a.test', folder: folder._id }).expect(400);
  await bob.delete(`/api/folders/${folder._id}`).expect(404);
  const item = await add(alice, { folder: folder._id });
  assert.equal((await alice.get('/api/folders')).body.data[0].itemCount, 1);
  await alice.put(`/api/folders/${folder._id}`).send({ name: 'Home' }).expect(200);
  await alice.delete(`/api/folders/${folder._id}`).expect(200);
  assert.equal((await Content.findById(item._id)).folder, undefined);
});

test('downloads staged and stored originals', async () => {
  const { body } = await alice.post('/api/content').field('title', 'x').attach('file', Buffer.from('raw'), '日本.txt').expect(201);
  const url = `/api/content/${body.data._id}/download`;
  const buffered = (req) => req.buffer(true).parse((res, cb) => {
    let text = '';
    res.on('data', (c) => { text += c; });
    res.on('end', () => cb(null, text));
  });
  const first = await buffered(alice.get(url)).expect(200);
  assert.equal(first.body, 'raw');
  assert.match(first.headers['content-disposition'], /^attachment/);
  assert.match(first.headers['content-disposition'], /%E6%97%A5%E6%9C%AC/);

  await Content.updateOne({ _id: body.data._id }, { $set: { status: 'ready', isPublic: true }, $unset: { stagedFile: 1 } });
  assert.equal((await buffered(bob.get(url)).expect(200)).body, 'original bytes');
  assert.match(ml.of('file')[0].url.pathname, new RegExp(alice.id)); // the owner's file, not the viewer's
  ml.file = async () => [404, '{}'];
  await alice.get(url).expect(404);
  ml.file = async () => [500, '{}'];
  await alice.get(url).expect(503);
});

test('search is limited to the user and skips items being removed', async () => {
  const good = await add(alice, { title: 'Good' });
  const going = await add(alice);
  await Content.updateOne({ _id: going._id }, { status: 'cancelling', generation: 1 });
  ml.query = async () => [200, { answer: 'Yes [1]', sources: [{ index: 1, content_id: good._id, source: 'https://example.com', snippet: 's' }] }];
  const { body } = await alice.post('/api/search').send({ query: 'hi' }).expect(200);
  assert.equal(body.data.sources[0].title, 'Good');
  assert.deepEqual(JSON.parse(ml.of('query')[0].body), { user_id: alice.id, query: 'hi', general: false, history: [], exclude_content_ids: [going._id] });
  await alice.post('/api/search').send({ query: { a: 1 } }).expect(400);
  ml.query = async () => [503, { message: 'AI answers need GOOGLE_API_KEY to be configured' }];
  assert.match((await alice.post('/api/search').send({ query: 'hi' }).expect(503)).body.message, /GOOGLE_API_KEY/);
});

test('free plan stops at 50 items', async () => {
  await Content.insertMany(Array.from({ length: 50 }, () => ({ user: alice.id, title: 'x', source: 'x' })));
  await alice.post('/api/content').send({ title: 'x', url: 'https://a.test' }).expect(403);
  const Subscription = require('../../models/Subscription');
  await Subscription.create({ user: alice.id, plan: 'premium', status: 'active' });
  await alice.post('/api/content').send({ title: 'x', url: 'https://a.test' }).expect(201);
});

test('stats, activity and export', async () => {
  const item = await add(alice, { title: 'Kept title', tags: ['a', 'b'] });
  await add(alice, { tags: ['a'] });
  await alice.delete(`/api/content/${item._id}`).expect(200);
  const stats = (await alice.get('/api/user/stats').expect(200)).body.data;
  assert.equal(stats.totalContents, 1);
  assert.deepEqual(stats.tags, [{ name: 'a', count: 1 }]);
  assert.deepEqual(stats.types, [{ name: 'url', count: 1 }]);
  const activity = (await alice.get('/api/user/activity').expect(200)).body.data;
  assert.deepEqual([activity[0].action, activity[0].title], ['delete_content', 'Kept title']);
  const dump = (await alice.get('/api/user/export').expect(200)).body;
  assert.equal(dump.contents.length, 1);
  assert.equal(JSON.stringify(dump).includes('password'), false);
  assert.equal((await bob.get('/api/user/stats')).body.data.totalContents, 0);
});

test('an upload the client abandons leaves nothing in storage', async () => {
  const net = require('net');
  const mongoose = require('mongoose');
  const chunks = mongoose.connection.collection('uploads.chunks');
  const before = await chunks.countDocuments();
  const server = require('../../app').listen(0);
  const socket = net.connect(server.address().port);
  socket.write(`POST /api/content HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${alice.token}\r\n`
    + 'Content-Type: multipart/form-data; boundary=B\r\nContent-Length: 9000000\r\n\r\n'
    + '--B\r\nContent-Disposition: form-data; name="file"; filename="a.txt"\r\n\r\n');
  socket.write(Buffer.alloc(2 * 1024 * 1024, 'a'));
  await until(async () => await chunks.countDocuments() > before, 'chunks to be written');
  socket.destroy();
  await until(async () => await chunks.countDocuments() === before, 'chunks to be removed');
  server.close();
});

test('accepts form-encoded bodies', async () => {
  const { body } = await alice.post('/api/content').type('form').send({ title: 'x', url: 'https://a.test', tags: 'a,b' }).expect(201);
  assert.deepEqual(body.data.tags, ['a', 'b']);
});
