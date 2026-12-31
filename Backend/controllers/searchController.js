const ml = require('../services/mlService');
const Content = require('../models/Content');
const { readLanguage, languageName } = require('../utils/language');
const { HttpError, str, id } = require('../utils/http');

exports.performSearch = async (req, res) => {
  const query = str(req.body.query, 'Query', { required: true, max: 2000 });
  const language = languageName(req.body.language === undefined ? req.user.language : readLanguage(req.body.language));
  const contentId = req.body.contentId ? id(req.body.contentId, 'contentId') : undefined;
  if (contentId && !await Content.exists({ _id: contentId, user: req.user._id, status: 'ready' })) {
    throw new HttpError(404, 'Content not found, or not processed yet');
  }
  // Items being cancelled or deleted may still have vectors for a moment.
  const unusable = await Content.find({ user: req.user._id, status: { $ne: 'ready' }, generation: { $gt: 0 } }).distinct('_id');

  let result;
  try {
    result = await ml.query({ userId: req.user._id, query, contentId, excludeContentIds: unusable, language });
  } catch (error) {
    throw new HttpError(503, error.message);
  }

  const contents = await Content.find({
    user: req.user._id, _id: { $in: result.sources.map((s) => s.content_id) },
  }, 'title contentType');
  // Asking about one item reads all of it, so list only the passages the answer cites.
  const cited = new Set([...result.answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
  const sources = contentId ? result.sources.filter((s) => cited.has(s.index)) : result.sources;
  const byId = new Map(contents.map((c) => [c.id, c]));
  res.json({
    success: true,
    data: {
      answer: result.answer,
      sources: sources.map(({ content_id: contentId, ...source }) => ({
        ...source,
        contentId,
        title: byId.get(contentId)?.title ?? source.source,
        contentType: byId.get(contentId)?.contentType,
      })),
    },
  });
};
