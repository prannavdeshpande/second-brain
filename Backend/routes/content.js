const express = require('express');
const content = require('../controllers/contentController');
const notes = require('../controllers/noteController');
const { protect } = require('../middleware/authMiddleware');
const { uploadLimiter, shareLimiter, searchLimiter, previewLimiter } = require('../middleware/rateLimit');
const upload = require('../middleware/uploadMiddleware');
const { asyncHandler } = require('../utils/http');

const router = express.Router();
router.use(protect);

router.route('/')
  .get(asyncHandler(content.getAllContent))
  .post(uploadLimiter, asyncHandler(content.requireRoom), upload.single('file'), asyncHandler(content.uploadContent));

// Before /:id, which would otherwise match these.
router.get('/shared', asyncHandler(content.getSharedContent));
router.get('/public', asyncHandler(content.getPublicContent));
router.post('/preview', previewLimiter, asyncHandler(content.previewLink));

router.route('/:id')
  .get(asyncHandler(content.getContent))
  .put(asyncHandler(content.updateContent))
  .delete(asyncHandler(content.deleteContent));

router.get('/:id/download', asyncHandler(content.downloadContent));
router.post('/:id/summary', searchLimiter, asyncHandler(content.summarizeContent));
router.route('/:id/note').get(asyncHandler(notes.getNote)).put(asyncHandler(notes.updateNote));
router.get('/:id/text', asyncHandler(content.readContent));
router.get('/:id/cover', asyncHandler(content.getCover));
router.put('/:id/text', uploadLimiter, asyncHandler(notes.updateText));
router.post('/:id/note/suggest', searchLimiter, asyncHandler(notes.suggestSummary));
router.post('/:id/cancel', asyncHandler(content.cancelContent));
router.post('/:id/retry', uploadLimiter, asyncHandler(content.retryContent));
router.get('/:id/share', asyncHandler(content.listShares));
router.post('/:id/share', shareLimiter, asyncHandler(content.shareContent));
router.delete('/:id/share/:userId', asyncHandler(content.unshareContent));

module.exports = router;
