const Content = require('../models/Content');
const Folder = require('../models/Folder');
const Note = require('../models/Note');
const User = require('../models/User');
const { pickHighlight } = require('../services/highlights');
const { HttpError, str } = require('../utils/http');

const DAY = 24 * 60 * 60 * 1000;
const FORGOTTEN_DAYS = 21;
const brief = '_id title description contentType fileType createdAt';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Everything a weekly review needs, in one request. */
exports.getReview = async (req, res) => {
  const mine = { user: req.user._id, status: 'ready' };
  const distilled = await Note.find({ user: req.user._id, summary: { $ne: '' } }).distinct('content');
  const old = new Date(Date.now() - FORGOTTEN_DAYS * DAY);
  const inbox = { ...mine, folder: null };
  const toDistill = { ...mine, _id: { $nin: distilled } };
  const [inboxItems, inboxCount, distillItems, distillCount, projects, forgotten] = await Promise.all([
    Content.find(inbox, brief).sort({ createdAt: -1 }).limit(10).lean(),
    Content.countDocuments(inbox),
    // Favourites first: they are the ones worth the effort.
    Content.find(toDistill, brief).sort({ isFavorite: -1, createdAt: -1 }).limit(10).lean(),
    Content.countDocuments(toDistill),
    Folder.find({ user: req.user._id, kind: 'project', archivedAt: null }, 'name goal deadline').lean(),
    Content.find({ ...mine, createdAt: { $lt: old }, $or: [{ lastOpenedAt: null }, { lastOpenedAt: { $lt: old } }] }, brief)
      .sort({ lastOpenedAt: 1, createdAt: 1 }).limit(1).lean(),
  ]);
  const spotlight = await pickHighlight(req.user._id);
  projects.sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity) || a.name.localeCompare(b.name));
  res.json({
    success: true,
    data: {
      inbox: { count: inboxCount, items: inboxItems },
      toDistill: { count: distillCount, items: distillItems },
      projects,
      resurface: forgotten[0] ?? null,
      spotlight,
    },
  });
};

/** Topics come from the person's own tags, and each reason is a fact about them. */
exports.getTopics = async (req, res) => {
  const [user, distilled, tags] = await Promise.all([
    User.findById(req.user._id, 'dismissedTopics').lean(),
    Note.find({ user: req.user._id, summary: { $ne: '' } }).distinct('content'),
    Content.aggregate([
      { $match: { user: req.user._id, status: 'ready' } },
      { $unwind: '$tags' },
      { $group: {
        _id: '$tags',
        ids: { $push: '$_id' },
        folders: { $addToSet: '$folder' },
        seen: { $max: { $ifNull: ['$lastOpenedAt', '$createdAt'] } },
      } },
      { $match: { 'ids.1': { $exists: true } } },
    ]),
  ]);
  const dismissed = new Set(user?.dismissedTopics);
  const done = new Set(distilled.map(String));
  const topics = tags.filter((tag) => !dismissed.has(tag._id)).map(({ _id: topic, ids, folders, seen }) => {
    const days = Math.floor((Date.now() - seen) / DAY);
    const count = ids.length;
    const spread = folders.filter(Boolean).length;
    const base = { topic, contentIds: ids.slice(-20) };
    if (days >= FORGOTTEN_DAYS) {
      return { ...base, score: 300 + count, reason: `${plural(count, 'item')}, not opened for ${plural(days, 'day')}`, question: `What did I save about ${topic}?` };
    }
    if (count >= 3 && !ids.some((key) => done.has(String(key)))) {
      return { ...base, score: 200 + count, reason: `${plural(count, 'item')}, none summarized yet`, question: `What are the main points in my notes about ${topic}?` };
    }
    if (spread >= 2) {
      return { ...base, score: 100 + count, reason: `Appears in ${plural(spread, 'folder')}`, question: `How do my notes about ${topic} connect?` };
    }
    return { ...base, score: count, reason: plural(count, 'item'), question: `What do my notes say about ${topic}?` };
  });
  topics.sort((a, b) => b.score - a.score || a.topic.localeCompare(b.topic));
  res.json({ success: true, data: topics.slice(0, 6).map(({ score, ...topic }) => topic) });
};

exports.dismissTopic = async (req, res) => {
  const topic = str(req.body.topic, 'Topic', { required: true, max: 50 });
  const { dismissedTopics = [] } = await User.findById(req.user._id, 'dismissedTopics').lean() ?? {};
  if (dismissedTopics.length >= 500 && !dismissedTopics.includes(topic)) throw new HttpError(400, 'Too many dismissed topics');
  await User.updateOne({ _id: req.user._id }, { $addToSet: { dismissedTopics: topic } });
  res.json({ success: true, message: 'Topic dismissed' });
};
