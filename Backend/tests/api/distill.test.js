const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { ml, start, stop, until, newUser } = require('./helper');

let request, Content, Note, Notebook, queue;
before(async () => {
  request = await start();
  Content = require('../../models/Content');
  Note = require('../../models/Note');
  Notebook = require('../../models/Notebook');
  await Promise.all([Note, Notebook].map((Model) => Model.createIndexes()));
  queue = require('../../services/queue');
  queue.start();
});
after(stop);
beforeEach(() => ml.reset());

const ready = (user, id) => until(async () => (await user.get(`/api/content/${id}`)).body.data?.status === 'ready', 'ready');
async function add(user, { text = 'original bytes', name = 'note.md', ...fields } = {}) {
  const post = user.post('/api/content').field('title', fields.title || 'A note');
  for (const [key, value] of Object.entries(fields)) if (key !== 'title') post.field(key, value);
  const { body } = await post.attach('file', Buffer.from(text), name).expect(201);
  await ready(user, body.data._id);
  return body.data._id;
}
async function addUrl(user, title = 'A page') {
  const { body } = await user.post('/api/content').send({ title, url: 'https://example.com/a' }).expect(201);
  await ready(user, body.data._id);
  return body.data._id;
}
const mark = (text, quote, level) => ({ start: text.indexOf(quote), end: text.indexOf(quote) + quote.length, level, quote });

test('a note is distilled layer by layer', async () => {
  const user = await newUser(request);
  const text = 'One idea. The best idea. Another idea.';
  ml.file = async () => [200, text];
  const url = `/api/content/${await add(user)}/note`;
  const { body: fresh } = await user.get(url).expect(200);
  assert.deepEqual(fresh.data, { text, truncated: false, editable: true, marks: [], summary: '', revision: 0, stage: 1 });

  const bold = mark(text, 'The best idea.', 'bold');
  const highlight = mark(text, 'best', 'highlight');
  const save = async (body) => (await user.put(url).send(body).expect(200)).body.data;
  assert.equal((await save({ revision: 0, marks: [bold] })).stage, 2);
  assert.equal((await save({ revision: 1, marks: [bold, highlight] })).stage, 3);
  const done = await save({ revision: 2, summary: 'Pick the best.' });
  assert.deepEqual([done.stage, done.revision, done.marks.length], [4, 3, 2]);
  assert.deepEqual((await user.get(url)).body.data.marks, [bold, highlight]);
});

test('note edits are validated and cannot overwrite newer ones', async () => {
  const user = await newUser(request);
  const url = `/api/content/${await add(user)}/note`;
  const good = { start: 0, end: 3, level: 'bold', quote: 'ori' };
  for (const body of [
    {}, { revision: 0 }, { revision: '0', summary: 'x' }, { revision: 0, marks: 'x' }, { revision: 0, marks: [null] },
    { revision: 0, marks: [{ ...good, level: 'red' }] }, { revision: 0, marks: [{ ...good, end: 0 }] },
    { revision: 0, marks: [{ ...good, quote: 'longer than it says' }] }, { revision: 0, summary: { $ne: 1 } },
    { revision: 0, summary: 'x'.repeat(10001) },
  ]) await user.put(url).send(body).expect(400);
  await user.put(url).send({ revision: 5, summary: 'x' }).expect(409);
  const results = await Promise.all(['a', 'b'].map((summary) => user.put(url).send({ revision: 0, summary })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  await user.put(url).send({ revision: 0, summary: 'stale' }).expect(409);
});

test('distilling is only for the owner', async () => {
  const [owner, other] = [await newUser(request), await newUser(request)];
  const id = await add(owner, { isPublic: 'true' });
  await other.get(`/api/content/${id}`).expect(200);
  await other.get(`/api/content/${id}/note`).expect(404);
  await other.put(`/api/content/${id}/note`).send({ revision: 0, summary: 'x' }).expect(404);
  await other.put(`/api/content/${id}/text`).send({ revision: 0, text: 'x' }).expect(404);
  await other.post(`/api/content/${id}/note/suggest`).expect(404);
  await request.get(`/api/content/${id}/note`).expect(401);
});

test('editing the text indexes it again and keeps the marks that still fit', async () => {
  const user = await newUser(request);
  const before = 'Keep this. Drop that.';
  ml.file = async () => [200, before];
  const id = await add(user);
  await user.put(`/api/content/${id}/note`).send({ revision: 0, marks: [mark(before, 'Keep this', 'bold'), mark(before, 'Drop', 'highlight')] }).expect(200);

  await Content.updateOne({ _id: id }, { aiSummary: 'Old.' });
  const text = 'New start. Keep this.\nÉnd';
  await user.put(`/api/content/${id}/text`).send({ revision: 0, text }).expect(409);
  const { body } = await user.put(`/api/content/${id}/text`).send({ revision: 1, text: text.replace('\n', '\r\n') }).expect(200);
  assert.deepEqual(body.data.marks, [mark(text, 'Keep this', 'bold')]);
  assert.equal(body.data.marksLost, 1);
  assert.equal((await Content.findById(id)).aiSummary, undefined); // it was about the old text
  await ready(user, id);
  const last = ml.of('ingest').at(-1);
  assert.equal(last.generation, 2);
  assert.ok(Buffer.from(last.body, 'latin1').toString().includes(text));
  const content = await Content.findById(id);
  assert.deepEqual([content.stagedFile, content.size], [undefined, Buffer.byteLength(text)]);
  assert.equal(await require('mongoose').connection.collection('uploads.files').countDocuments({ _id: content.stagedFile ?? null }), 0);
});

test('text can only be edited when nothing would be lost', async () => {
  const user = await newUser(request);
  const page = await addUrl(user);
  const { body } = await user.get(`/api/content/${page}/note`).expect(200);
  assert.deepEqual([body.data.text, body.data.editable], ['extracted text', false]);
  await user.put(`/api/content/${page}/text`).send({ revision: 0, text: 'x' }).expect(400);

  const id = await add(user);
  await user.put(`/api/content/${id}/text`).send({ revision: 0, text: '  ' }).expect(400);
  await user.put(`/api/content/${id}/text`).send({ revision: 0, text: 'x'.repeat(1024 * 1024 + 1) }).expect(413);
  ml.file = async () => [200, 'x'.repeat(1024 * 1024 + 1)];
  const long = await user.get(`/api/content/${id}/note`).expect(200);
  assert.deepEqual([long.body.data.truncated, long.body.data.editable], [true, false]);
  await user.put(`/api/content/${id}/text`).send({ revision: 0, text: 'short' }).expect(400);
  ml.text = async () => [500, {}];
  await user.get(`/api/content/${page}/note`).expect(503);
  await Content.updateOne({ _id: page }, { status: 'failed' });
  await user.get(`/api/content/${page}/note`).expect(409);
});

test('a suggested summary is not saved, and asking about one item stays inside it', async () => {
  const user = await newUser(request);
  const other = await newUser(request);
  const id = await add(user);
  ml.query = async () => [200, { answer: 'A [1].', sources: [1, 2].map((index) => ({ index, content_id: id, source: 'note.md', score: 1, snippet: 's' })) }];
  ml.summary = async () => [200, { summary: '**Short**, clear.' }];
  await user.put('/api/user/profile').send({ language: 'hi' }).expect(200);
  await user.put(`/api/content/${id}/note`).send({ revision: 0, marks: [mark('extracted text', 'text', 'highlight')] }).expect(200);
  const { body } = await user.post(`/api/content/${id}/note/suggest`).expect(200);
  assert.equal(body.data.summary, 'Short, clear.');
  assert.equal((await Note.findOne({ content: id })).summary, '');
  assert.deepEqual(JSON.parse(ml.of('summary').at(-1).body), { language: 'Hindi', focus: 'text' });

  const answer = await user.post('/api/search').send({ query: 'q', contentId: id }).expect(200);
  assert.deepEqual(answer.body.data.sources.map((s) => s.index), [1]);
  assert.equal(JSON.parse(ml.of('query').at(-1).body).content_id, id);
  await other.post('/api/search').send({ query: 'q', contentId: id }).expect(404);
  await user.post('/api/search').send({ query: 'q', contentId: { $ne: null } }).expect(400);
  ml.summary = async () => [200, { summary: null }];
  await user.post(`/api/content/${id}/note/suggest`).expect(422);
  ml.summary = async () => [503, { message: 'AI summaries need GOOGLE_API_KEY to be configured' }];
  const failed = await user.post(`/api/content/${id}/note/suggest`).expect(503);
  assert.match(failed.body.message, /GOOGLE_API_KEY/);
});

test('folders are projects, areas or resources, and can be archived', async () => {
  const user = await newUser(request);
  const { body: plain } = await user.post('/api/folders').send({ name: 'Old style' }).expect(201);
  assert.deepEqual([plain.data.kind, plain.data.goal, plain.data.archivedAt], ['resource', null, null]);
  const { body: made } = await user.post('/api/folders').send({ name: 'Site', kind: 'project', goal: 'Go live', deadline: '2026-01-31' }).expect(201);
  assert.deepEqual([made.data.kind, made.data.goal, made.data.deadline], ['project', 'Go live', '2026-01-31T00:00:00.000Z']);
  const url = `/api/folders/${made.data._id}`;
  for (const body of [{}, { kind: 'archive' }, { deadline: 'soon' }, { deadline: '2026-13-45' }, { archived: 'maybe' }, { goal: { $ne: 1 } }]) {
    await user.put(url).send(body).expect(400);
  }
  const { body: archived } = await user.put(url).send({ archived: true }).expect(200);
  assert.ok(archived.data.archivedAt);
  const { body: restored } = await user.put(url).send({ archived: false, deadline: null }).expect(200);
  assert.deepEqual([restored.data.archivedAt, restored.data.deadline, restored.data.kind, restored.data.name], [null, null, 'project', 'Site']);
  await (await newUser(request)).put(url).send({ archived: true }).expect(404);
  const list = await user.get('/api/folders').expect(200);
  assert.deepEqual(Object.keys(list.body.data[0]), Object.keys(made.data));
});

test('a shared notebook is a saved copy without private details', async () => {
  const user = await newUser(request);
  const text = 'Public words';
  ml.file = async () => [200, text];
  const [note, page] = [await add(user, { title: 'Mine', tags: 'secret-tag', name: 'private-name.md' }), await addUrl(user)];
  await user.put(`/api/content/${note}/note`).send({ revision: 0, summary: 'Sum', marks: [mark(text, 'words', 'highlight')] }).expect(200);
  const { body: made } = await user.post('/api/notebooks').send({ title: 'Book', items: [note, page, note], draft: 'My *draft*' }).expect(201);
  assert.deepEqual(made.data.items.map((i) => i._id), [note, page]);
  assert.equal(made.data.share, null);
  const url = `/api/notebooks/${made.data._id}`;
  await user.put(`${url}/link`).expect(409);
  const { body: link } = await user.post(`${url}/link`).expect(201);
  await user.post(`${url}/link`).expect(409);
  assert.equal((await user.get(url)).body.data.share.token, link.data.token);
  const stored = JSON.stringify(await Notebook.findById(made.data._id).lean());
  assert.equal(stored.includes(link.data.token), false);

  const open = () => request.get(`/api/public/notebooks/${link.data.token}`);
  const res = await open().expect(200);
  assert.match(res.headers['x-robots-tag'], /noindex/);
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
  assert.deepEqual(res.body.data.items[0], { title: 'Mine', contentType: 'file', fileType: 'md', summary: 'Sum', highlights: ['words'], text });
  assert.equal(res.body.data.items[1].url, 'https://example.com/a');
  const seen = JSON.stringify(res.body);
  for (const secret of [user.email, user.id, note, page, made.data._id, 'secret-tag', 'private-name']) assert.equal(seen.includes(secret), false, secret);

  await user.put(url).send({ title: 'Changed', draft: 'private thoughts' }).expect(200);
  assert.equal((await open()).body.data.title, 'Book');
  await user.put(`${url}/link`).expect(200);
  assert.equal((await open()).body.data.title, 'Changed');

  await user.delete(`/api/content/${note}`).expect(200);
  assert.deepEqual((await open()).body.data.items.map((i) => i.title), ['A page']);
  await until(async () => !await Note.exists({ content: note }), 'note removed');
  await user.delete(`${url}/link`).expect(200);
  await open().expect(404);
  const { body: again } = await user.post(`${url}/link`).expect(201);
  assert.notEqual(again.data.token, link.data.token);
  for (const bad of ['x', 'x'.repeat(43)]) await request.get(`/api/public/notebooks/${bad}`).expect(404);
});

test('notebooks hold only their owner\'s content', async () => {
  const [owner, other] = [await newUser(request), await newUser(request)];
  const id = await add(owner, { isPublic: 'true' });
  await owner.post(`/api/content/${id}/share`).send({ email: other.email }).expect(200);
  await other.post('/api/notebooks').send({ title: 'T', items: [id] }).expect(400);
  await other.post('/api/notebooks').send({ items: [] }).expect(400);
  await other.post('/api/notebooks').send({ title: 'T', items: [{ $ne: null }] }).expect(400);
  const { body } = await owner.post('/api/notebooks').send({ title: 'T', items: [id] }).expect(201);
  const url = `/api/notebooks/${body.data._id}`;
  await other.get(url).expect(404);
  await other.put(url).send({ title: 'x' }).expect(404);
  await other.delete(url).expect(404);
  await other.post(`${url}/link`).expect(404);
  await other.delete(`${url}/link`).expect(404);
  const { body: list } = await owner.get('/api/notebooks').expect(200);
  assert.deepEqual(list.data.map((n) => [n.title, n.itemCount, n.isShared, 'share' in n]), [['T', 1, false, false]]);
  assert.equal((await other.get('/api/notebooks')).body.data.length, 0);
  await owner.delete(url).expect(200);
  await owner.get(url).expect(404);
});

test('review and topics state facts about the person\'s own content', async () => {
  const [user, other] = [await newUser(request), await newUser(request)];
  assert.deepEqual((await user.get('/api/topics/suggested').expect(200)).body.data, []);
  const { body: folder } = await user.post('/api/folders').send({ name: 'P', kind: 'project', deadline: '2027-01-01' });
  const ids = [];
  for (let i = 0; i < 3; i += 1) ids.push(await add(user, { title: `n${i}`, tags: 'design', ...(i === 0 && { folder: folder.data._id }) }));
  await add(other, { tags: 'hidden' });
  const review = (await user.get('/api/review').expect(200)).body.data;
  assert.deepEqual([review.inbox.count, review.toDistill.count, review.projects.map((p) => p.name), review.resurface], [2, 3, ['P'], null]);
  const topic = async () => (await user.get('/api/topics/suggested')).body.data;
  assert.match((await topic())[0].reason, /3 items, none summarized yet/);

  const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  await Content.collection.updateMany({ user: (await Content.findById(ids[0])).user }, { $set: { createdAt: old }, $unset: { lastOpenedAt: 1 } });
  assert.match((await topic())[0].reason, /not opened for 40 days/);
  assert.ok((await user.get('/api/review')).body.data.resurface);
  await user.get(`/api/content/${ids[1]}/note`).expect(200);
  assert.doesNotMatch((await topic())[0].reason, /not opened/);
  await user.post('/api/topics/dismiss').send({ topic: 'design' }).expect(200);
  assert.deepEqual(await topic(), []);
  assert.equal('dismissedTopics' in (await user.get('/api/auth/me')).body.data, false);
});

test('export includes distilled work, and deleting the account removes it', async () => {
  const user = await newUser(request);
  const id = await add(user);
  await user.put(`/api/content/${id}/note`).send({ revision: 0, summary: 'Kept' }).expect(200);
  const { body: book } = await user.post('/api/notebooks').send({ title: 'T', items: [id] }).expect(201);
  const { body: link } = await user.post(`/api/notebooks/${book.data._id}/link`).expect(201);
  const { body } = await user.get('/api/user/export').expect(200);
  assert.deepEqual([body.notes[0].summary, body.notebooks[0].title, 'share' in body.notebooks[0]], ['Kept', 'T', false]);
  await user.delete('/api/user').send({ password: 'password1' }).expect(200);
  await request.get(`/api/public/notebooks/${link.data.token}`).expect(404);
  assert.equal(await Note.countDocuments({ content: id }) + await Notebook.countDocuments({ _id: book.data._id }), 0);
});

test('lists show highlights, and one of them returns each day', async () => {
  const [user, other] = [await newUser(request), await newUser(request)];
  const text = 'A short one. This one says something by itself, so it is the better choice.';
  ml.file = async () => [200, text];
  const [id, plain] = [await add(user), await add(user)];
  const review = async (who) => (await who.get('/api/review').expect(200)).body.data.spotlight;
  assert.equal(await review(user), null);
  await user.put(`/api/content/${id}/note`).send({ revision: 0, marks: [mark(text, 'short', 'highlight'), mark(text, 'so it', 'bold'), mark(text, 'This one says something by itself', 'highlight')] }).expect(200);
  const { data } = (await user.get('/api/content')).body;
  const [marked, bare] = [id, plain].map((key) => data.find((c) => c._id === key));
  assert.deepEqual([marked.highlight, marked.highlightCount, 'highlight' in bare], ['This one says something by itself', 2, false]);
  const spotlight = await review(user);
  assert.equal(spotlight._id, id);
  assert.ok(['short', 'This one says something by itself'].includes(spotlight.quote));
  assert.equal(await review(other), null);
  await user.put(`/api/content/${id}`).send({ isPublic: true }).expect(200);
  assert.equal('highlight' in (await other.get(`/api/content/${id}`)).body.data, false);
});

test('recently opened items come first when asked for', async () => {
  const user = await newUser(request);
  const [a, b] = [await add(user), await add(user)];
  await add(user);
  await user.get(`/api/content/${b}`).expect(200);
  await user.get(`/api/content/${a}/note`).expect(200);
  const opened = async () => (await user.get('/api/content?sort=opened').expect(200)).body.data.map((c) => c._id);
  assert.deepEqual((await opened()).slice(0, 2), [a, b]);
  await user.get('/api/content?sort=size').expect(400);
});
