const mongoose = require('mongoose');
const User = require('../models/User');
const Subscription = require('../models/Subscription');
const stripeService = require('../services/stripe');
const { isPaid } = require('../services/plans');
const { HttpError, str } = require('../utils/http');
const { clientUrl, stripe: config } = require('../config/env');

function planForPrice(priceId) {
  const match = Object.entries(config.prices).find(([, prices]) => priceId && Object.values(prices).includes(priceId));
  return match?.[0];
}

/** Only return to our own frontend. */
function returnUrl(value, name, fallback) {
  const url = str(value, name, { max: 2000 });
  if (!url) return clientUrl + fallback;
  let origin;
  try {
    ({ origin } = new URL(url));
  } catch { /* handled below */ }
  if (origin !== new URL(clientUrl).origin) throw new HttpError(400, `${name} must be a URL on ${clientUrl}`);
  return url;
}

exports.createCheckoutSession = async (req, res) => {
  const stripe = stripeService.getStripe();
  const { user } = req;
  const plan = str(req.body.plan, 'plan', { required: true });
  const period = str(req.body.period, 'period') || 'monthly';
  const prices = Object.hasOwn(config.prices, plan) ? config.prices[plan] : {};
  const price = Object.hasOwn(prices, period) && prices[period];
  if (!price) throw new HttpError(400, 'Invalid plan selected');

  let subscription = await Subscription.findOne({ user: user.id });
  if (isPaid(subscription)) {
    throw new HttpError(409, 'You already have a subscription. Use the customer portal to change it.');
  }
  if (!subscription?.stripeCustomerId) {
    const customer = await stripe.customers.create(
      { email: user.email, name: user.name, metadata: { userId: user.id } },
      { idempotencyKey: `customer-${user.id}` }
    );
    subscription = await Subscription.findOneAndUpdate(
      { user: user.id }, { stripeCustomerId: customer.id }, { upsert: true, returnDocument: 'after' }
    );
  }

  const session = await stripe.checkout.sessions.create({
    customer: subscription.stripeCustomerId,
    line_items: [{ price, quantity: 1 }],
    mode: 'subscription',
    success_url: returnUrl(req.body.successUrl, 'successUrl', '/settings?checkout=success'),
    cancel_url: returnUrl(req.body.cancelUrl, 'cancelUrl', '/pricing'),
    metadata: { userId: user.id, plan },
    subscription_data: { metadata: { userId: user.id } },
  });
  res.json({ success: true, id: session.id, url: session.url });
};

exports.getCustomerPortal = async (req, res) => {
  const stripe = stripeService.getStripe();
  const subscription = await Subscription.findOne({ user: req.user.id });
  if (!subscription?.stripeCustomerId) throw new HttpError(400, 'No subscription found for this user');
  const session = await stripe.billingPortal.sessions.create({
    customer: subscription.stripeCustomerId,
    return_url: returnUrl(req.body.returnUrl, 'returnUrl', '/settings'),
  });
  res.json({ success: true, url: session.url });
};

/**
 * Copy a subscription's current state from Stripe. Webhooks can repeat or arrive
 * out of order, so the event only tells us which subscription to look up.
 */
async function syncSubscription(subscriptionId) {
  const remote = await stripeService.getStripe().subscriptions.retrieve(subscriptionId);
  const customer = typeof remote.customer === 'string' ? remote.customer : remote.customer.id;
  const [item] = remote.items.data;

  let local = await Subscription.findOne({ stripeCustomerId: customer });
  if (!local) {
    const { userId } = remote.metadata || {};
    if (!mongoose.isValidObjectId(userId) || !await User.exists({ _id: userId })) return; // Account was deleted.
    local = await Subscription.findOneAndUpdate(
      { user: userId }, { stripeCustomerId: customer }, { upsert: true, returnDocument: 'after' }
    );
  }
  const next = { plan: planForPrice(item.price.id), status: remote.status };
  if (!next.plan) throw new Error(`Stripe price ${item.price.id} is not in the configured plans`);
  // News about an old, ended subscription must not replace the one in use.
  if (local.stripeSubscriptionId !== remote.id && isPaid(local) && !isPaid(next)) return;

  const periodEnd = remote.current_period_end ?? item.current_period_end;
  await Subscription.updateOne({ _id: local._id }, {
    ...next,
    stripeSubscriptionId: remote.id,
    ...(periodEnd && { currentPeriodEnd: new Date(periodEnd * 1000) }),
  });
}

exports.handleWebhook = async (req, res) => {
  const stripe = stripeService.getStripe();
  // Stripe's library accepts an empty secret, which would let anyone sign events.
  if (!config.webhookSecret) throw new HttpError(503, 'Billing webhooks are not configured');
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], config.webhookSecret);
  } catch {
    throw new HttpError(400, 'Invalid webhook signature');
  }
  const { object } = event.data;
  if (event.type === 'checkout.session.completed' && object.subscription) {
    await syncSubscription(object.subscription);
  } else if (/^customer\.subscription\.(created|updated|deleted)$/.test(event.type)) {
    await syncSubscription(object.id);
  }
  res.json({ received: true });
};
