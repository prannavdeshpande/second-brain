const ml = require('../services/mlService');
const { ask, checkItem, readQuestion } = require('../services/ask');
const { id } = require('../utils/http');

/** One question by itself. Conversations are in chatController. */
exports.performSearch = async (req, res) => {
  const question = readQuestion(req.body, req.user);
  const contentId = req.body.contentId ? id(req.body.contentId, 'contentId') : undefined;
  if (contentId) await checkItem(contentId, req.user);
  res.json({ success: true, data: await ask(req.user, question, { contentId }) });
};

/** Whether questions can be answered and new items read right now. */
exports.getStatus = async (req, res) => {
  const health = await ml.health().catch(() => null);
  res.json({ success: true, data: { processing: Boolean(health), ai: Boolean(health?.answers_configured) } });
};
