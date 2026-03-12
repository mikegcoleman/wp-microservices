const express = require('express');
const { connectWithRetry: connectDB, pool } = require('./db');
const { connectWithRetry: connectMQ } = require('./rabbitmq');
const searchRouter = require('./routes/search');

const app = express();
const PORT = parseInt(process.env.PORT || '3005');

app.use(express.json());

// Health endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'search-service' });
});

// Routes
app.use('/search', searchRouter);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

async function handlePostEvent(routingKey, message) {
  try {
    if (routingKey === 'post.created' || routingKey === 'post.updated') {
      const {
        id,
        title,
        content,
        excerpt,
        author_name,
        slug,
        category_name,
        status,
        published_at,
      } = message;

      if (!id || !title || !content || !slug) {
        console.warn('Received malformed post event, skipping:', message);
        return;
      }

      await pool.query(
        `INSERT INTO search_index (post_id, title, content, excerpt, author_name, slug, category_name, status, published_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
         ON CONFLICT (post_id) DO UPDATE SET
           title = EXCLUDED.title,
           content = EXCLUDED.content,
           excerpt = EXCLUDED.excerpt,
           author_name = EXCLUDED.author_name,
           slug = EXCLUDED.slug,
           category_name = EXCLUDED.category_name,
           status = EXCLUDED.status,
           published_at = EXCLUDED.published_at,
           updated_at = NOW()`,
        [
          id,
          title,
          content,
          excerpt || null,
          author_name || null,
          slug,
          category_name || null,
          status || 'published',
          published_at || null,
        ]
      );

      console.log(`Indexed post ${id} (${routingKey})`);
    } else if (routingKey === 'post.deleted') {
      const { post_id } = message;
      if (!post_id) {
        console.warn('Received malformed post.deleted event, skipping:', message);
        return;
      }

      await pool.query('DELETE FROM search_index WHERE post_id = $1', [post_id]);
      console.log(`Removed post ${post_id} from search index`);
    } else {
      console.warn('Unknown routing key:', routingKey);
    }
  } catch (err) {
    console.error(`Error handling ${routingKey} event:`, err.message);
    throw err; // Re-throw so the message gets nack'd
  }
}

async function start() {
  try {
    await connectDB(15, 2000);
    await connectMQ(handlePostEvent, 15, 2000);

    app.listen(PORT, () => {
      console.log(`search-service listening on port ${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start search-service:', err.message);
    process.exit(1);
  }
}

start();
