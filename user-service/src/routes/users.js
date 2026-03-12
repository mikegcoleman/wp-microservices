const express = require('express');
const { pool } = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

function profileFields(user) {
  return {
    id: user.id,
    username: user.username,
    display_name: user.display_name,
    bio: user.bio,
    avatar_url: user.avatar_url,
    role: user.role,
    created_at: user.created_at instanceof Date ? user.created_at.toISOString() : user.created_at,
  };
}

function fullFields(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    display_name: user.display_name,
    bio: user.bio,
    avatar_url: user.avatar_url,
    role: user.role,
    created_at: user.created_at instanceof Date ? user.created_at.toISOString() : user.created_at,
    updated_at: user.updated_at instanceof Date ? user.updated_at.toISOString() : user.updated_at,
  };
}

// GET /users — admin only, paginated list
router.get('/', authenticate, requireAdmin, async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  try {
    const countResult = await pool.query('SELECT COUNT(*) FROM users');
    const total = parseInt(countResult.rows[0].count);

    const result = await pool.query(
      'SELECT * FROM users ORDER BY created_at DESC LIMIT $1 OFFSET $2',
      [limit, offset]
    );

    return res.json({
      data: result.rows.map(fullFields),
      meta: { total, page, limit },
    });
  } catch (err) {
    console.error('List users error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /users/:id — public profile
router.get('/:id', async (req, res) => {
  const { id } = req.params;
  if (isNaN(parseInt(id))) {
    return res.status(400).json({ error: 'Invalid user id' });
  }

  try {
    const result = await pool.query('SELECT * FROM users WHERE id = $1', [parseInt(id)]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ data: profileFields(result.rows[0]) });
  } catch (err) {
    console.error('Get user error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /users/:id — own user or admin
router.put('/:id', authenticate, async (req, res) => {
  const { id } = req.params;
  const targetId = parseInt(id);

  if (isNaN(targetId)) {
    return res.status(400).json({ error: 'Invalid user id' });
  }

  // Only admin or the user themselves can update
  if (req.user.role !== 'admin' && req.user.id !== targetId) {
    return res.status(403).json({ error: 'Forbidden: you can only update your own profile' });
  }

  const { display_name, bio, avatar_url } = req.body;

  // Build dynamic update — only update provided fields
  const updates = [];
  const values = [];
  let idx = 1;

  if (display_name !== undefined) {
    updates.push(`display_name = $${idx++}`);
    values.push(display_name);
  }
  if (bio !== undefined) {
    updates.push(`bio = $${idx++}`);
    values.push(bio);
  }
  if (avatar_url !== undefined) {
    updates.push(`avatar_url = $${idx++}`);
    values.push(avatar_url);
  }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'No updatable fields provided (display_name, bio, avatar_url)' });
  }

  updates.push(`updated_at = NOW()`);
  values.push(targetId);

  try {
    const result = await pool.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ data: fullFields(result.rows[0]) });
  } catch (err) {
    console.error('Update user error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
