const express = require('express');
const { pool } = require('../db');

const router = express.Router();

// GET /search?q=query&page=1&limit=10
router.get('/', async (req, res) => {
  try {
    const query = (req.query.q || '').trim();
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 10));
    const offset = (page - 1) * limit;

    if (!query) {
      return res.status(400).json({ error: 'Query parameter "q" is required' });
    }

    // Convert query into a tsquery — use plainto_tsquery for natural language input
    const countResult = await pool.query(
      `SELECT COUNT(*) AS total
       FROM search_index
       WHERE status = 'published'
         AND search_vector @@ plainto_tsquery('english', $1)`,
      [query]
    );
    const total = parseInt(countResult.rows[0].total);

    const searchResult = await pool.query(
      `SELECT
         post_id,
         title,
         excerpt,
         author_name,
         slug,
         category_name,
         published_at,
         ts_rank(search_vector, plainto_tsquery('english', $1)) AS rank
       FROM search_index
       WHERE status = 'published'
         AND search_vector @@ plainto_tsquery('english', $1)
       ORDER BY rank DESC
       LIMIT $2 OFFSET $3`,
      [query, limit, offset]
    );

    res.json({
      data: searchResult.rows,
      meta: {
        total,
        page,
        limit,
        query,
      },
    });
  } catch (err) {
    console.error('GET /search error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /search/suggestions?q=query
router.get('/suggestions', async (req, res) => {
  try {
    const query = (req.query.q || '').trim();

    if (!query) {
      return res.status(400).json({ error: 'Query parameter "q" is required' });
    }

    // Use ILIKE prefix match for title suggestions
    const result = await pool.query(
      `SELECT post_id, title, slug
       FROM search_index
       WHERE status = 'published'
         AND title ILIKE $1
       ORDER BY title ASC
       LIMIT 5`,
      [`${query}%`]
    );

    res.json({ data: result.rows });
  } catch (err) {
    console.error('GET /search/suggestions error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /search/index — upsert a document (called by WordPress plugin or other producers)
// Body: { post_id, title, content, excerpt, author_name, slug, status, category_name, published_at }
router.post('/index', async (req, res) => {
  try {
    const { post_id, title, content, excerpt, author_name, slug, status, category_name, published_at } = req.body;

    if (!post_id || !title || !slug) {
      return res.status(400).json({ error: 'post_id, title, and slug are required' });
    }

    await pool.query(
      `INSERT INTO search_index (post_id, title, content, excerpt, author_name, slug, status, category_name, published_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
       ON CONFLICT (post_id) DO UPDATE SET
         title        = EXCLUDED.title,
         content      = EXCLUDED.content,
         excerpt      = EXCLUDED.excerpt,
         author_name  = EXCLUDED.author_name,
         slug         = EXCLUDED.slug,
         status       = EXCLUDED.status,
         category_name = EXCLUDED.category_name,
         published_at = EXCLUDED.published_at,
         updated_at   = NOW()`,
      [
        post_id,
        title,
        content || '',
        excerpt || '',
        author_name || '',
        slug,
        status || 'published',
        category_name || '',
        published_at || null,
      ]
    );

    res.status(200).json({ data: { post_id, indexed: true } });
  } catch (err) {
    console.error('POST /search/index error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /search/index/:postId — remove a document from the index
router.delete('/index/:postId', async (req, res) => {
  try {
    const postId = parseInt(req.params.postId);
    if (isNaN(postId)) return res.status(400).json({ error: 'Invalid post ID' });

    const result = await pool.query('DELETE FROM search_index WHERE post_id = $1', [postId]);
    const deleted = result.rowCount > 0;

    res.json({ data: { post_id: postId, deleted } });
  } catch (err) {
    console.error('DELETE /search/index error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
