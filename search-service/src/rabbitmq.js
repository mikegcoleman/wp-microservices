const amqplib = require('amqplib');

const EXCHANGE = 'wordpress';
const EXCHANGE_TYPE = 'topic';
const QUEUE_NAME = 'search-service-events';
const BINDING_PATTERN = 'post.*';
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://rabbitmq';

let channelRef = null;

async function connectWithRetry(messageHandler, maxAttempts = 15, delayMs = 2000) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const connection = await amqplib.connect(RABBITMQ_URL);
      const channel = await connection.createChannel();
      channelRef = channel;

      await channel.assertExchange(EXCHANGE, EXCHANGE_TYPE, { durable: true });
      await channel.assertQueue(QUEUE_NAME, { durable: true });
      await channel.bindQueue(QUEUE_NAME, EXCHANGE, BINDING_PATTERN);

      channel.prefetch(1);
      channel.consume(QUEUE_NAME, async (msg) => {
        if (!msg) return;
        try {
          const routingKey = msg.fields.routingKey;
          const content = JSON.parse(msg.content.toString());
          await messageHandler(routingKey, content);
          channel.ack(msg);
        } catch (err) {
          console.error('Error processing message:', err.message);
          channel.nack(msg, false, false); // discard malformed messages
        }
      });

      console.log('Connected to RabbitMQ, subscribed to post.* events');

      connection.on('error', (err) => {
        console.error('RabbitMQ connection error:', err.message);
        channelRef = null;
        setTimeout(() => connectWithRetry(messageHandler, maxAttempts, delayMs), delayMs);
      });

      connection.on('close', () => {
        console.warn('RabbitMQ connection closed, reconnecting...');
        channelRef = null;
        setTimeout(() => connectWithRetry(messageHandler, maxAttempts, delayMs), delayMs);
      });

      return;
    } catch (err) {
      console.error(`RabbitMQ connection attempt ${attempt}/${maxAttempts} failed: ${err.message}`);
      if (attempt === maxAttempts) {
        throw new Error('Failed to connect to RabbitMQ after maximum attempts');
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

module.exports = { connectWithRetry };
