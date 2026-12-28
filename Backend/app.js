const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const passport = require('passport');
const { clientUrl, trustProxy } = require('./config/env');
const { handleWebhook } = require('./controllers/billingController');
const { asyncHandler, notFound, errorHandler } = require('./utils/http');

require('./config/passport').setup(passport);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', trustProxy);

// Stripe signs the raw body, so this comes before JSON parsing.
app.post('/api/billing/webhook', express.raw({ type: 'application/json' }), asyncHandler(handleWebhook));

app.use(cors({ origin: clientUrl, exposedHeaders: ['Content-Disposition', 'Retry-After'] }));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.get('/', (req, res) => res.json({ message: 'Welcome to Second Brain API v2' }));
app.get('/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({ status: connected ? 'healthy' : 'unhealthy' });
});
app.use('/api/auth', require('./routes/auth'));
app.use('/api/content', require('./routes/content'));
app.use('/api/folders', require('./routes/folders'));
app.use('/api/search', require('./routes/search'));
app.use('/api/user', require('./routes/user'));
app.use('/api/billing', require('./routes/billing'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
