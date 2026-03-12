const amqplib = require('amqplib');

const EXCHANGE = 'wordpress';
const EXCHANGE_TYPE = 'topic';
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://rabbitmq';

let channel = null;

async function connectWithRetry(maxAttempts = 15, delayMs = 2000) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const connection = await amqplib.connect(RABBITMQ_URL);
      channel = await connection.createChannel();
      await channel.assertExchange(EXCHANGE, EXCHANGE_TYPE, { durable: true });
      console.log('Connected to RabbitMQ');

      connection.on('error', (err) => {
        console.error('RabbitMQ connection error:', err.message);
        channel = null;
        setTimeout(() => connectWithRetry(), delayMs);
      });

      connection.on('close', () => {
        console.warn('RabbitMQ connection closed, reconnecting...');
        channel = null;
        setTimeout(() => connectWithRetry(), delayMs);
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

function publish(routingKey, message) {
  if (!channel) {
    console.warn('RabbitMQ channel not available, skipping publish:', routingKey);
    return false;
  }
  try {
    const content = Buffer.from(JSON.stringify(message));
    channel.publish(EXCHANGE, routingKey, content, { persistent: true });
    return true;
  } catch (err) {
    console.error('Failed to publish message:', err.message);
    return false;
  }
}

module.exports = { connectWithRetry, publish };
