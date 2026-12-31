const express = require('express');
const chats = require('../controllers/chatController');
const { protect } = require('../middleware/authMiddleware');
const { searchLimiter } = require('../middleware/rateLimit');
const { asyncHandler } = require('../utils/http');

const router = express.Router();
router.use(protect);

router.route('/').get(asyncHandler(chats.listChats)).post(searchLimiter, asyncHandler(chats.startChat));
router.route('/:id')
  .get(asyncHandler(chats.getChat))
  .put(asyncHandler(chats.renameChat))
  .delete(asyncHandler(chats.deleteChat));
router.post('/:id/messages', searchLimiter, asyncHandler(chats.addMessage));

module.exports = router;
