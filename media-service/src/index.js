const express = require('express');
const multer = require('multer');
const { connectWithRetry } = require('./db');
const { ensureBucket } = require('./storage');
const mediaRoutes = require('./routes/media');

const app = express();
const PORT = parseInt(process.env.PORT || '3004');

app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'media-service' });
});

// Routes
app.use('/media', mediaRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  try {
    await connectWithRetry();
    await ensureBucket();
    app.listen(PORT, () => {
      console.log(`media-service listening on port ${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start media-service:', err.message);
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
