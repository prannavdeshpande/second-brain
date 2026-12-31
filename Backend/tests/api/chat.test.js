const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { ml, start, stop, until, newUser } = require('./helper');

let request;
before(async () => {
  request = await start();
  require('../../services/queue').start();
});
after(stop);
beforeEach(() => ml.reset());

const sent = () => JSON.parse(ml.of('query').at(-1).body);
async function add(user) {
  const { body } = await user.post('/api/content').field('title', 'Kata').attach('file', Buffer.from('text'), 'a.txt').expect(201);
  const id = body.data._id;
  await until(async () => (await user.get(`/api/content/${id}`)).body.data.status === 'ready', 'ready');
  return id;
}
const reply = (id, extra) => async () => [200, {
  answer: 'Its own VM [2].', general: 'A pod is a group.', sources: [1, 2].map((index) => ({ index, content_id: id, source: 'a.txt', page: null, score: 0.5, snippet: `s${index}` })), ...extra,
}];

test('a chat keeps its questions and answers, and follow-ups know them', async () => {
  const user = await newUser(request);
  const item = await add(user);
  ml.query = reply(item);
  const { data: chat } = (await user.post('/api/chats').send({ query: 'What is\na pod?', general: true }).expect(201)).body;
  assert.equal(chat.title, 'What is a pod?');
  const [first] = chat.messages;
  assert.deepEqual([first.answer, first.general], ['Its own VM [2].', 'A pod is a group.']);
  assert.deepEqual(first.sources.map((s) => [s.index, s.contentId, s.title]), [[2, item, 'Kata']]); // only what is cited
  assert.deepEqual([sent().general, sent().history], [true, []]);

  const { data: second } = (await user.post(`/api/chats/${chat._id}/messages`).send({ query: 'And its price?' }).expect(201)).body;
  assert.equal(second.question, 'And its price?');
  assert.deepEqual(sent().history, [{ question: 'What is\na pod?', answer: 'Its own VM [2].\n\nA pod is a group.' }]);
  assert.equal(sent().general, false);

  const { data: other } = (await user.post('/api/chats').send({ query: 'x'.repeat(100) }).expect(201)).body;
  assert.deepEqual([other.title.length, sent().history], [80, []]); // a new chat starts fresh
  assert.deepEqual((await user.get('/api/chats')).body.data.map((c) => c._id), [other._id, chat._id]);
  assert.equal((await user.get(`/api/chats/${chat._id}`)).body.data.messages.length, 2);
  assert.equal((await user.get('/api/user/export')).body.chats.length, 2);

  await user.put(`/api/chats/${chat._id}`).send({ title: 'Pods' }).expect(200);
  await user.put(`/api/chats/${chat._id}`).send({ title: ' ' }).expect(400);
  assert.deepEqual((await user.get('/api/chats')).body.data.map((c) => c.title.slice(0, 4)), ['xxxx', 'Pods']);
  await user.delete(`/api/chats/${other._id}`).expect(200);
  await user.get(`/api/chats/${other._id}`).expect(404);
});

test('only the last turns are sent, and a failed question is not saved', async () => {
  const user = await newUser(request);
  const { data: chat } = (await user.post('/api/chats').send({ query: 'q0' }).expect(201)).body;
  const url = `/api/chats/${chat._id}`;
  for (let i = 1; i < 8; i += 1) await user.post(`${url}/messages`).send({ query: `q${i}` }).expect(201);
  assert.deepEqual(sent().history.map((t) => t.question), ['q1', 'q2', 'q3', 'q4', 'q5', 'q6']);
  ml.query = async () => [503, { message: 'The Gemini usage limit was reached. Try again later' }];
  assert.match((await user.post(`${url}/messages`).send({ query: 'q8' }).expect(503)).body.message, /limit/);
  await user.post('/api/chats').send({ query: 'q9' }).expect(503);
  assert.equal((await user.get(url)).body.data.messages.length, 8);
  assert.equal((await user.get('/api/chats')).body.data.length, 1);
  await user.post(`${url}/messages`).send({ query: ' ' }).expect(400);
  await user.post(`${url}/messages`).send({ query: 'q', general: 'maybe' }).expect(400);
});

test('chats are private, and a deleted item leaves them', async () => {
  const [user, other] = [await newUser(request), await newUser(request)];
  const item = await add(user);
  ml.query = reply(item);
  const { data: chat } = (await user.post('/api/chats').send({ query: 'q', about: item }).expect(201)).body;
  assert.deepEqual([chat.about, sent().content_id], [item, item]);
  const url = `/api/chats/${chat._id}`;
  await other.post('/api/chats').send({ query: 'q', about: item }).expect(404);
  for (const call of [other.get(url), other.put(url).send({ title: 'x' }), other.delete(url), other.post(`${url}/messages`).send({ query: 'q' })]) await call.expect(404);
  await request.get('/api/chats').expect(401);
  assert.equal((await other.get('/api/chats')).body.data.length, 0);

  await user.delete(`/api/content/${item}`).expect(200);
  const { data: kept } = (await user.get(url).expect(200)).body;
  assert.deepEqual([kept.messages[0].answer, kept.messages[0].sources], ['Its own VM [2].', []]);
  await user.post(`${url}/messages`).send({ query: 'q' }).expect(404);
  await user.delete('/api/user').send({ password: 'password1' }).expect(200);
  assert.equal(await require('../../models/Chat').countDocuments({ _id: chat._id }), 0);
});

test('the status is the real one', async () => {
  const user = await newUser(request);
  const status = async () => (await user.get('/api/search/status').expect(200)).body.data;
  assert.deepEqual(await status(), { processing: true, ai: true });
  ml.health = async () => [200, { status: 'healthy', answers_configured: false }];
  assert.deepEqual(await status(), { processing: true, ai: false });
  ml.health = async () => [503, {}];
  assert.deepEqual(await status(), { processing: false, ai: false });
  await request.get('/api/search/status').expect(401);
});
