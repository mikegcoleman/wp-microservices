const express = require('express');
const slugify = require('slugify');
const { pool } = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// GET /categories
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.*, COUNT(p.id) FILTER (WHERE p.status = 'published') AS post_count
       FROM categories c
       LEFT JOIN posts p ON p.category_id = c.id
       GROUP BY c.id
       ORDER BY c.name ASC`
    );
    res.json({ data: result.rows, meta: { total: result.rows.length, page: 1, limit: result.rows.length } });
  } catch (err) {
    console.error('GET /categories error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /categories (admin only)
router.post('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ error: 'name is required' });

    const slug = slugify(name, { lower: true, strict: true, trim: true });

    const result = await pool.query(
      `INSERT INTO categories (name, slug, description) VALUES ($1, $2, $3) RETURNING *`,
      [name, slug, description || null]
    );

    res.status(201).json({ data: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Category with that name or slug already exists' });
    }
    console.error('POST /categories error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /categories/:id (admin only)
router.put('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid category ID' });

    const existing = await pool.query('SELECT * FROM categories WHERE id = $1', [id]);
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Category not found' });

    const { name, description } = req.body;
    const cat = existing.rows[0];

    const newName = name !== undefined ? name : cat.name;
    const newDescription = description !== undefined ? description : cat.description;
    const newSlug = name ? slugify(name, { lower: true, strict: true, trim: true }) : cat.slug;

    const result = await pool.query(
      `UPDATE categories SET name = $1, slug = $2, description = $3 WHERE id = $4 RETURNING *`,
      [newName, newSlug, newDescription, id]
    );

    res.json({ data: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Category with that name or slug already exists' });
    }
    console.error('PUT /categories/:id error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /categories/:id (admin only)
router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid category ID' });

    const result = await pool.query('DELETE FROM categories WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Category not found' });

    res.json({ data: { message: 'Category deleted successfully' } });
  } catch (err) {
    console.error('DELETE /categories/:id error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
