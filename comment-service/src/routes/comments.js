const express = require('express');
const { pool } = require('../db');
const { authenticate, optionalAuthenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

function formatComment(c) {
  return {
    id: c.id,
    post_id: c.post_id,
    parent_id: c.parent_id,
    author_id: c.author_id,
    author_name: c.author_name,
    author_email: c.author_email,
    content: c.content,
    status: c.status,
    created_at: c.created_at instanceof Date ? c.created_at.toISOString() : c.created_at,
    updated_at: c.updated_at instanceof Date ? c.updated_at.toISOString() : c.updated_at,
  };
}

// GET /comments?postId=X&page=1&limit=20
// Returns approved comments for a post, threaded (parent_id included)
router.get('/', async (req, res) => {
  const { postId } = req.query;
  if (!postId || isNaN(parseInt(postId))) {
    return res.status(400).json({ error: 'postId query parameter is required and must be a number' });
  }

  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  try {
    const countResult = await pool.query(
      `SELECT COUNT(*) FROM comments WHERE post_id = $1 AND status = 'approved'`,
      [parseInt(postId)]
    );
    const total = parseInt(countResult.rows[0].count);

    const result = await pool.query(
      `SELECT * FROM comments
       WHERE post_id = $1 AND status = 'approved'
       ORDER BY created_at ASC
       LIMIT $2 OFFSET $3`,
      [parseInt(postId), limit, offset]
    );

    return res.json({
      data: result.rows.map(formatComment),
      meta: { total, page, limit },
    });
  } catch (err) {
    console.error('List comments error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /comments/pending — admin only
router.get('/pending', authenticate, requireAdmin, async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  try {
    const countResult = await pool.query(
      `SELECT COUNT(*) FROM comments WHERE status = 'pending'`
    );
    const total = parseInt(countResult.rows[0].count);

    const result = await pool.query(
      `SELECT * FROM comments WHERE status = 'pending' ORDER BY created_at ASC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    return res.json({
      data: result.rows.map(formatComment),
      meta: { total, page, limit },
    });
  } catch (err) {
    console.error('Pending comments error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /comments — auth optional
router.post('/', optionalAuthenticate, async (req, res) => {
  const { post_id, parent_id, content, author_name, author_email } = req.body;

  if (!post_id || isNaN(parseInt(post_id))) {
    return res.status(400).json({ error: 'post_id is required and must be a number' });
  }
  if (!content || content.trim().length === 0) {
    return res.status(400).json({ error: 'content is required' });
  }

  let resolvedAuthorId = null;
  let resolvedAuthorName = null;
  let resolvedAuthorEmail = null;
  let status = 'pending'; // Default for guest comments

  if (req.user) {
    // Authenticated user
    resolvedAuthorId = req.user.id;
    resolvedAuthorName = req.user.username;
    resolvedAuthorEmail = req.user.email;
    // Admins and authors get auto-approved
    status = 'approved';
  } else {
    // Guest comment — require author_name and author_email
    if (!author_name || author_name.trim().length === 0) {
      return res.status(400).json({ error: 'author_name is required for guest comments' });
    }
    if (!author_email || author_email.trim().length === 0) {
      return res.status(400).json({ error: 'author_email is required for guest comments' });
    }
    resolvedAuthorName = author_name.trim();
    resolvedAuthorEmail = author_email.trim().toLowerCase();
  }

  // Validate parent_id if provided
  if (parent_id !== undefined && parent_id !== null) {
    if (isNaN(parseInt(parent_id))) {
      return res.status(400).json({ error: 'parent_id must be a number' });
    }
    try {
      const parentCheck = await pool.query(
        'SELECT id, post_id FROM comments WHERE id = $1',
        [parseInt(parent_id)]
      );
      if (parentCheck.rows.length === 0) {
        return res.status(404).json({ error: 'Parent comment not found' });
      }
      if (parentCheck.rows[0].post_id !== parseInt(post_id)) {
        return res.status(400).json({ error: 'Parent comment belongs to a different post' });
      }
    } catch (err) {
      console.error('Parent comment check error:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  try {
    const result = await pool.query(
      `INSERT INTO comments (post_id, parent_id, author_id, author_name, author_email, content, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        parseInt(post_id),
        parent_id ? parseInt(parent_id) : null,
        resolvedAuthorId,
        resolvedAuthorName,
        resolvedAuthorEmail,
        content.trim(),
        status,
      ]
    );

    const statusCode = status === 'approved' ? 201 : 202;
    return res.status(statusCode).json({ data: formatComment(result.rows[0]) });
  } catch (err) {
    console.error('Create comment error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /comments/:id — auth required, own comment or admin
router.put('/:id', authenticate, async (req, res) => {
  const commentId = parseInt(req.params.id);
  if (isNaN(commentId)) {
    return res.status(400).json({ error: 'Invalid comment id' });
  }

  const { content } = req.body;
  if (!content || content.trim().length === 0) {
    return res.status(400).json({ error: 'content is required' });
  }

  try {
    const existing = await pool.query('SELECT * FROM comments WHERE id = $1', [commentId]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    const comment = existing.rows[0];

    // Check ownership: admin can edit any, authors only their own
    if (req.user.role !== 'admin' && comment.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you can only edit your own comments' });
    }

    // Don't allow editing deleted/spam comments
    if (comment.status === 'deleted' || comment.status === 'spam') {
      return res.status(400).json({ error: `Cannot edit a comment with status '${comment.status}'` });
    }

    const result = await pool.query(
      `UPDATE comments SET content = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [content.trim(), commentId]
    );

    return res.json({ data: formatComment(result.rows[0]) });
  } catch (err) {
    console.error('Update comment error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /comments/:id — auth required, own comment or admin
// Soft-delete: sets status = 'deleted'
router.delete('/:id', authenticate, async (req, res) => {
  const commentId = parseInt(req.params.id);
  if (isNaN(commentId)) {
    return res.status(400).json({ error: 'Invalid comment id' });
  }

  try {
    const existing = await pool.query('SELECT * FROM comments WHERE id = $1', [commentId]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    const comment = existing.rows[0];

    if (req.user.role !== 'admin' && comment.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you can only delete your own comments' });
    }

    if (comment.status === 'deleted') {
      return res.status(400).json({ error: 'Comment is already deleted' });
    }

    const result = await pool.query(
      `UPDATE comments SET status = 'deleted', updated_at = NOW() WHERE id = $1 RETURNING *`,
      [commentId]
    );

    return res.json({ data: formatComment(result.rows[0]) });
  } catch (err) {
    console.error('Delete comment error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /comments/:id/approve — admin only
router.put('/:id/approve', authenticate, requireAdmin, async (req, res) => {
  const commentId = parseInt(req.params.id);
  if (isNaN(commentId)) {
    return res.status(400).json({ error: 'Invalid comment id' });
  }

  try {
    const result = await pool.query(
      `UPDATE comments SET status = 'approved', updated_at = NOW() WHERE id = $1 RETURNING *`,
      [commentId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    return res.json({ data: formatComment(result.rows[0]) });
  } catch (err) {
    console.error('Approve comment error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
