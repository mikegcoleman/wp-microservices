const express = require('express');
const slugify = require('slugify');
const { pool } = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// GET /tags
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT t.*, COUNT(pt.post_id) AS post_count
       FROM tags t
       LEFT JOIN post_tags pt ON pt.tag_id = t.id
       GROUP BY t.id
       ORDER BY t.name ASC`
    );
    res.json({ data: result.rows, meta: { total: result.rows.length, page: 1, limit: result.rows.length } });
  } catch (err) {
    console.error('GET /tags error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /tags (auth required)
router.post('/', authenticate, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: 'name is required' });

    const slug = slugify(name, { lower: true, strict: true, trim: true });

    const result = await pool.query(
      `INSERT INTO tags (name, slug) VALUES ($1, $2) RETURNING *`,
      [name, slug]
    );

    res.status(201).json({ data: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Tag with that name already exists' });
    }
    console.error('POST /tags error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /tags/:id (admin only)
router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid tag ID' });

    const result = await pool.query('DELETE FROM tags WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Tag not found' });

    res.json({ data: { message: 'Tag deleted successfully' } });
  } catch (err) {
    console.error('DELETE /tags/:id error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
