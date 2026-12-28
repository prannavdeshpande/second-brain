const express = require('express');
const user = require('../controllers/userController');
const { protect } = require('../middleware/authMiddleware');
const { authLimiter } = require('../middleware/rateLimit');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.delete('/', authLimiter, protect, asyncHandler(user.deleteAccount));
router.get('/profile', protect, asyncHandler(user.getProfile));
router.put('/profile', protect, asyncHandler(user.updateProfile));
router.get('/activity', protect, asyncHandler(user.getActivity));
router.get('/stats', protect, asyncHandler(user.getStats));
router.get('/export', protect, asyncHandler(user.exportData));

module.exports = router;
