const express = require('express');
const { connectWithRetry: connectDB } = require('./db');
const { connectWithRetry: connectRabbitMQ, subscribe } = require('./rabbitmq');
const { pool } = require('./db');

const commentRoutes = require('./routes/comments');

const app = express();
const PORT = parseInt(process.env.PORT || '3003');

app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'comment-service' });
});

// Routes
app.use('/comments', commentRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

async function setupEventHandlers() {
  // Listen for post.deleted events and cascade-delete all comments for that post
  await subscribe('post.deleted', async (message) => {
    const postId = message.post_id || message.id;
    if (!postId) {
      console.warn('post.deleted event missing post_id/id field:', message);
      return;
    }
    console.log(`Received post.deleted for post_id=${postId}, deleting comments...`);
    try {
      const result = await pool.query(
        `DELETE FROM comments WHERE post_id = $1`,
        [parseInt(postId)]
      );
      console.log(`Deleted ${result.rowCount} comment(s) for post_id=${postId}`);
    } catch (err) {
      console.error(`Failed to delete comments for post_id=${postId}:`, err.message);
      throw err; // Re-throw so the message is nacked
    }
  });
}

async function start() {
  try {
    await connectDB();
    await connectRabbitMQ();
    await setupEventHandlers();

    app.listen(PORT, () => {
      console.log(`comment-service listening on port ${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start comment-service:', err.message);
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully');
  process.exit(0);
});

start();
