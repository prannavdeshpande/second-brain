const express = require('express');
const review = require('../controllers/reviewController');
const { protect } = require('../middleware/authMiddleware');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.get('/review', protect, asyncHandler(review.getReview));
router.get('/topics/suggested', protect, asyncHandler(review.getTopics));
router.post('/topics/dismiss', protect, asyncHandler(review.dismissTopic));

module.exports = router;
