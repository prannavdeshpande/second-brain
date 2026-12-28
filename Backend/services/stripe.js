const { stripe: config } = require('../config/env');
const { HttpError } = require('../utils/http');

let client;

exports.getStripe = () => {
  if (!config.secretKey) throw new HttpError(503, 'Billing is not configured');
  client ||= require('stripe')(config.secretKey);
  return client;
};
