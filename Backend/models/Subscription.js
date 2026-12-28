const mongoose = require('mongoose');

const SubscriptionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.ObjectId, ref: 'User', required: true, unique: true },
  plan: { type: String, enum: ['free', 'premium', 'pro'], default: 'free' },
  // Stripe's own values
  status: {
    type: String,
    enum: ['active', 'trialing', 'past_due', 'unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused'],
    default: 'active',
  },
  stripeCustomerId: { type: String, unique: true, sparse: true },
  stripeSubscriptionId: { type: String, unique: true, sparse: true },
  currentPeriodEnd: { type: Date },
}, { timestamps: true });

module.exports = mongoose.model('Subscription', SubscriptionSchema);
