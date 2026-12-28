const Subscription = require('../models/Subscription');
const Content = require('../models/Content');

const LIMITS = { free: 50, premium: null, pro: null }; // null: unlimited
const ENTITLED = ['active', 'trialing'];

const isPaid = (sub) => Boolean(sub && sub.plan !== 'free' && ENTITLED.includes(sub.status));

async function getPlan(userId) {
  const subscription = await Subscription.findOne({ user: userId });
  const plan = isPaid(subscription) ? subscription.plan : 'free';
  return { plan, contentLimit: LIMITS[plan], subscription };
}

/** Parallel uploads can overshoot slightly; the limit is a plan nudge, not a hard cap. */
async function hasRoom(userId) {
  const { contentLimit } = await getPlan(userId);
  return contentLimit === null
    || await Content.countDocuments({ user: userId, status: { $ne: 'deleting' } }) < contentLimit;
}

module.exports = { getPlan, hasRoom, isPaid };
