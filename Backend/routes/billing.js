const express = require('express');
const { createCheckoutSession, getCustomerPortal } = require('../controllers/billingController');
const { protect } = require('../middleware/authMiddleware');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

// The webhook is mounted in app.js, before JSON parsing, because it needs the raw body.
router.post('/create-checkout-session', protect, asyncHandler(createCheckoutSession));
router.post('/customer-portal', protect, asyncHandler(getCustomerPortal));

module.exports = router;
