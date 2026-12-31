const Content = require('../models/Content');
const ml = require('./mlService');
const { readLanguage, languageName } = require('../utils/language');
const { HttpError, str, bool } = require('../utils/http');

const TURNS = 6;

/** What a person can send with any question. */
exports.readQuestion = (body, user) => ({
  query: str(body.query, 'Query', { required: true, max: 2000 }),
  language: languageName(body.language === undefined ? user.language : readLanguage(body.language)),
  general: bool(body.general, 'general') ?? false,
});

exports.checkItem = async (contentId, user) => {
  if (!await Content.exists({ _id: contentId, user: user._id, status: 'ready' })) {
    throw new HttpError(404, 'Content not found, or not processed yet');
  }
};

/** Answers a question from the person's own content. `messages` are the earlier ones in the same chat. */
exports.ask = async (user, { query, language, general }, { contentId, messages = [] } = {}) => {
  // Items being cancelled or deleted may still have vectors for a moment.
  const unusable = await Content.find({ user: user._id, status: { $ne: 'ready' }, generation: { $gt: 0 } }).distinct('_id');
  let result;
  try {
    result = await ml.query({
      userId: user._id,
      query,
      contentId,
      language,
      general,
      excludeContentIds: unusable,
      history: messages.slice(-TURNS).map((m) => ({
        question: m.question, answer: [m.answer, m.general].filter(Boolean).join('\n\n').slice(0, 20000),
      })),
    });
  } catch (error) {
    throw new HttpError(503, error.message);
  }

  const cited = new Set([...result.answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
  const used = result.sources.filter((s) => cited.has(s.index));
  const contents = await Content.find({ user: user._id, _id: { $in: used.map((s) => s.content_id) } }, 'title contentType');
  const byId = new Map(contents.map((c) => [c.id, c]));
  return {
    answer: result.answer,
    general: result.general ?? '',
    sources: used.map(({ content_id: id, ...source }) => ({
      ...source,
      contentId: id,
      title: byId.get(id)?.title ?? source.source,
      contentType: byId.get(id)?.contentType,
    })),
  };
};
