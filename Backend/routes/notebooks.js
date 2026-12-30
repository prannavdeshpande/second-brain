const express = require('express');
const notebooks = require('../controllers/notebookController');
const { protect } = require('../middleware/authMiddleware');
const { shareLimiter } = require('../middleware/rateLimit');
const { asyncHandler } = require('../utils/http');

const router = express.Router();
router.use(protect);

router.route('/').get(asyncHandler(notebooks.listNotebooks)).post(asyncHandler(notebooks.createNotebook));
router.route('/:id')
  .get(asyncHandler(notebooks.getNotebook))
  .put(asyncHandler(notebooks.updateNotebook))
  .delete(asyncHandler(notebooks.deleteNotebook));
router.route('/:id/link')
  .post(shareLimiter, asyncHandler(notebooks.shareNotebook))
  .put(shareLimiter, asyncHandler(notebooks.updateShare))
  .delete(asyncHandler(notebooks.unshareNotebook));

module.exports = router;
