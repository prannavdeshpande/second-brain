const express = require('express');
const { performSearch, getStatus } = require('../controllers/searchController');
const { protect } = require('../middleware/authMiddleware');
const { searchLimiter } = require('../middleware/rateLimit');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.get('/status', protect, asyncHandler(getStatus));
router.post('/', protect, searchLimiter, asyncHandler(performSearch));

module.exports = router;
