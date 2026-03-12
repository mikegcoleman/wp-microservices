const express = require('express');
const { connectWithRetry: connectDB } = require('./db');
const { connectWithRetry: connectMQ } = require('./rabbitmq');
const postsRouter = require('./routes/posts');
const categoriesRouter = require('./routes/categories');
const tagsRouter = require('./routes/tags');

const app = express();
const PORT = parseInt(process.env.PORT || '3002');

app.use(express.json());

// Health endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'post-service' });
});

// Routes
app.use('/posts', postsRouter);
app.use('/categories', categoriesRouter);
app.use('/tags', tagsRouter);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  try {
    await connectDB(15, 2000);
    await connectMQ(15, 2000);

    app.listen(PORT, () => {
      console.log(`post-service listening on port ${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start post-service:', err.message);
    process.exit(1);
  }
}

start();
