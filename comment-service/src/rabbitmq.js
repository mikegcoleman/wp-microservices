const amqp = require('amqplib');

const EXCHANGE = 'wordpress';
const EXCHANGE_TYPE = 'topic';
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://rabbitmq';

let connection = null;
let channel = null;

async function connectWithRetry(retries = 15, delay = 2000) {
  for (let i = 0; i < retries; i++) {
    try {
      connection = await amqp.connect(RABBITMQ_URL);
      channel = await connection.createChannel();
      await channel.assertExchange(EXCHANGE, EXCHANGE_TYPE, { durable: true });
      console.log('Connected to RabbitMQ');

      // Handle connection-level errors and reconnect
      connection.on('error', (err) => {
        console.error('RabbitMQ connection error:', err.message);
        scheduleReconnect();
      });
      connection.on('close', () => {
        console.warn('RabbitMQ connection closed, reconnecting...');
        scheduleReconnect();
      });

      return;
    } catch (err) {
      console.log(`RabbitMQ not ready (${i + 1}/${retries}): ${err.message}`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw new Error('Failed to connect to RabbitMQ');
}

let reconnectTimer = null;
function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    try {
      await connectWithRetry();
    } catch (err) {
      console.error('RabbitMQ reconnect failed:', err.message);
    }
  }, 2000);
}

/**
 * Subscribe to a routing key pattern on the wordpress exchange.
 * Creates a unique, exclusive queue for this consumer.
 * @param {string} routingKey  e.g. 'post.deleted'
 * @param {function} handler   async (message: object) => void
 */
async function subscribe(routingKey, handler) {
  if (!channel) {
    throw new Error('RabbitMQ channel not initialised — call connectWithRetry first');
  }

  // Durable named queue so messages survive brief restarts
  const queueName = `comment-service.${routingKey}`;
  await channel.assertQueue(queueName, { durable: true });
  await channel.bindQueue(queueName, EXCHANGE, routingKey);

  channel.consume(queueName, async (msg) => {
    if (!msg) return; // consumer cancelled
    try {
      const content = JSON.parse(msg.content.toString());
      await handler(content);
      channel.ack(msg);
    } catch (err) {
      console.error(`Error handling message [${routingKey}]:`, err.message);
      // Nack without requeue to avoid infinite loops; send to dead-letter if configured
      channel.nack(msg, false, false);
    }
  });

  console.log(`Subscribed to RabbitMQ routing key: ${routingKey}`);
}

function getChannel() {
  return channel;
}

module.exports = { connectWithRetry, subscribe, getChannel };
