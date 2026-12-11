import { createApp } from './app';
import { getConfig } from './config/env';

const config = getConfig();
const { app } = createApp({
  dbPath: config.dbPath,
  jwtSecret: config.jwtSecret,
  corsOrigin: config.corsOrigin,
  razorpayKeyId: config.razorpayKeyId,
  razorpayKeySecret: config.razorpayKeySecret,
  razorpayWebhookSecret: config.razorpayWebhookSecret
});

app.listen(config.port, () => {
  console.log(`Event Ticket Booking API listening on http://localhost:${config.port}`);
});
