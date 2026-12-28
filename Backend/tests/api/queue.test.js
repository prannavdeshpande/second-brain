const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { ml, start, stop, until, gate, newUser } = require('./helper');

let request, queue, Content, Job, uploads, user;
before(async () => {
  request = await start();
  queue = require('../../services/queue');
  Content = require('../../models/Content');
  Job = require('../../models/Job');
  uploads = require('../../services/uploads');
  user = await newUser(request);
  queue.start();
});
after(stop);
beforeEach(() => ml.reset());

const addFile = async (body = 'hello') => (await user.post('/api/content')
  .field('title', 'File').attach('file', Buffer.from(body), 'note.txt').expect(201)).body.data;
const addUrl = async () => (await user.post('/api/content')
  .send({ title: 'Link', url: 'https://example.com/a' }).expect(201)).body.data;
const status = async (id) => (await Content.findById(id))?.status;
const reaches = (id, wanted) => until(async () => await status(id) === wanted, `${wanted}`);
const settled = (id) => until(async () => !await Job.exists({ content: id, active: true }), 'job to finish');
const staged = async () => (await uploads.olderThan(new Date(Date.now() + 1000)).toArray()).length;

test('a file is queued, sent to the ML service and becomes ready', async () => {
  const item = await addFile('hello bytes');
  assert.equal(item.status, 'queued');
  await reaches(item._id, 'ready');
  await settled(item._id);
  const [call] = ml.of('ingest');
  assert.match(call.body, /hello bytes/);
  assert.match(call.body, new RegExp(user.id));
  assert.equal(call.key, 'ml-test-key');
  assert.equal(await staged(), 0);
});

test('temporary failures are retried with a newer generation', async () => {
  let n = 0;
  ml.ingest = async () => ((n += 1) < 3 ? [503, { message: 'busy' }] : [200, { type: 'url' }]);
  const item = await addUrl();
  await reaches(item._id, 'ready');
  assert.deepEqual(ml.of('ingest').map((c) => c.generation), [1, 2, 3]);
});

test('gives up after the maximum attempts; retry then works, file included', async () => {
  ml.ingest = async () => [503, { message: 'busy' }];
  const item = await addFile('keep me');
  await reaches(item._id, 'failed');
  await settled(item._id);
  assert.equal(ml.of('ingest').length, 3);
  const { body } = await user.get(`/api/content/${item._id}`).expect(200);
  assert.equal(body.data.error, 'busy');
  assert.equal(body.data.canRetry, true);

  ml.reset();
  await user.post(`/api/content/${item._id}/retry`).expect(200);
  await reaches(item._id, 'ready');
  assert.match(ml.of('ingest')[0].body, /keep me/);
  await user.post(`/api/content/${item._id}/retry`).expect(409);
});

test('permanent failures are not retried', async () => {
  ml.ingest = async () => [422, { code: 'extraction_failed', message: 'No text was found' }];
  const item = await addUrl();
  await reaches(item._id, 'failed');
  await settled(item._id);
  assert.equal(ml.of('ingest').length, 1);
  assert.equal((await Content.findById(item._id)).error, 'No text was found');
});

test('cancelling a running item aborts the request, then purges it', async () => {
  const { open, opened } = gate();
  ml.ingest = async () => { await opened; return [200, { type: 'url' }]; };
  const item = await addUrl();
  await until(() => ml.of('ingest').length, 'ingest to start');
  const { body } = await user.post(`/api/content/${item._id}/cancel`).expect(200);
  assert.equal(body.data.status, 'cancelling');
  await reaches(item._id, 'cancelled');
  assert.equal(ml.of('ingest')[0].aborted, true);
  assert.ok(ml.of('purge')[0].generation > ml.of('ingest')[0].generation);
  open();
  await settled(item._id);
  await user.post(`/api/content/${item._id}/cancel`).expect(409);
  ml.reset();
  await user.post(`/api/content/${item._id}/retry`).expect(200);
  await reaches(item._id, 'ready');
});

test('cancel wins when the ML service finishes at the same moment', async () => {
  // The status changes after the ML work is done but before it is committed.
  ml.ingest = async () => {
    await Content.updateOne({ status: 'processing' }, { status: 'cancelling' });
    return [200, { type: 'url' }];
  };
  const item = await addUrl();
  await reaches(item._id, 'cancelled');
  assert.equal(ml.of('purge').length, 1);
});

test('an item cancelled before it starts never reaches the ML service', async () => {
  await queue.stop();
  const item = await addUrl();
  const { body } = await user.post(`/api/content/${item._id}/cancel`).expect(200);
  assert.equal(body.data.status, 'cancelled');
  queue.start();
  await settled(item._id);
  assert.equal(ml.calls.length, 0);
});

test('deleting while processing removes everything', async () => {
  ml.ingest = () => new Promise(() => {});
  const item = await addFile();
  await until(() => ml.of('ingest').length, 'ingest to start');
  await user.delete(`/api/content/${item._id}`).expect(200);
  await user.get(`/api/content/${item._id}`).expect(404);
  await until(async () => !await Content.exists({ _id: item._id }), 'removal');
  assert.equal(ml.of('purge').length, 1);
  assert.equal(await staged(), 0);
});

test('deletion keeps trying beyond the normal attempt limit', async () => {
  const item = await addUrl();
  await reaches(item._id, 'ready');
  let n = 0;
  ml.purge = async () => ((n += 1) < 4 ? [500, {}] : [200, {}]);
  // Shorten the growing delay between attempts.
  const hurry = setInterval(() => Job.updateMany({ active: true, status: 'queued' }, { runAt: new Date() }), 20);
  await user.delete(`/api/content/${item._id}`).expect(200);
  await until(async () => !await Content.exists({ _id: item._id }), 'removal');
  clearInterval(hurry);
  assert.equal(n, 4);
});

test('a job left by a dead worker is picked up after its lease', async () => {
  await queue.stop();
  const item = await addUrl();
  await Content.updateOne({ _id: item._id }, { status: 'processing', generation: 1 });
  await Job.updateOne({ content: item._id }, { status: 'running', lockToken: 'dead', attempts: 1, leaseUntil: new Date(Date.now() + 150) });
  queue.start();
  await reaches(item._id, 'ready');
  assert.equal(ml.of('ingest')[0].generation, 2);
});

test('an item that keeps killing workers is failed, not retried forever', async () => {
  await queue.stop();
  const item = await addUrl();
  await Content.updateOne({ _id: item._id }, { status: 'processing', generation: 3 });
  await Job.updateOne({ content: item._id }, { status: 'running', lockToken: 'dead', attempts: 3, leaseUntil: new Date(0) });
  queue.start();
  await reaches(item._id, 'failed');
  assert.equal(ml.calls.length, 0);
});

test('a worker that lost its lease cannot commit or release the job', async () => {
  const { open, opened } = gate();
  ml.ingest = async (call) => { if (call.generation > 1) return [200, { type: 'url' }]; await opened; return [200, { type: 'youtube' }]; };
  const item = await addUrl();
  await until(() => ml.of('ingest').length, 'ingest to start');
  // Another worker takes over.
  await Job.updateOne({ content: item._id }, { lockToken: 'other', leaseUntil: new Date(Date.now() + 300) });
  await until(() => ml.of('ingest')[0].aborted, 'abort');
  assert.equal((await Job.findOne({ content: item._id })).lockToken, 'other');
  open();
  await reaches(item._id, 'ready');
  await settled(item._id);
  assert.equal((await Content.findById(item._id)).contentType, 'url'); // not the stale worker's result
  // A third attempt is allowed: this lease is so short that a busy machine can outlast it.
  const generations = ml.of('ingest').map((c) => c.generation);
  assert.deepEqual(generations, generations.map((_, i) => i + 1));
  assert.ok(generations.length >= 2);
});

test('shutdown returns running work to the queue without using an attempt', async () => {
  ml.ingest = () => new Promise(() => {});
  const item = await addFile('survives');
  await until(() => ml.of('ingest').length, 'ingest to start');
  await queue.stop();
  assert.equal(await status(item._id), 'queued');
  const job = await Job.findOne({ content: item._id, active: true });
  assert.deepEqual([job.status, job.attempts], ['queued', 0]);
  ml.reset();
  queue.start();
  await reaches(item._id, 'ready');
  assert.match(ml.of('ingest')[0].body, /survives/);
});

test('an item saved without a job is found by the sweep', async () => {
  const item = await Content.create({ user: user.id, title: 'Orphan', source: 'https://example.com', contentType: 'url' });
  await reaches(item._id, 'ready');
});

test('long work keeps its lease', async () => {
  ml.ingest = async () => { await new Promise((r) => { setTimeout(r, 1000); }); return [200, { type: 'url' }]; };
  const item = await addUrl();
  await reaches(item._id, 'ready');
  assert.equal(ml.of('ingest').length, 1);
});

test('concurrent enqueues create one live job', async () => {
  await queue.stop();
  const item = await addUrl();
  await Promise.all(Array.from({ length: 10 }, () => queue.enqueue(item._id)));
  assert.equal(await Job.countDocuments({ content: item._id, active: true }), 1);
  queue.start();
  await reaches(item._id, 'ready');
  assert.equal(ml.of('ingest').length, 1);
});
