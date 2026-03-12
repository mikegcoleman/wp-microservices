const express = require('express');
const slugify = require('slugify');
const { pool } = require('../db');
const { publish } = require('../rabbitmq');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

function makeSlug(title) {
  return slugify(title, { lower: true, strict: true, trim: true });
}

async function getPostWithDetails(client, postId) {
  const postResult = await client.query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug
     FROM posts p
     LEFT JOIN categories c ON p.category_id = c.id
     WHERE p.id = $1`,
    [postId]
  );
  if (postResult.rows.length === 0) return null;

  const post = postResult.rows[0];

  const tagsResult = await client.query(
    `SELECT t.id, t.name, t.slug
     FROM tags t
     JOIN post_tags pt ON pt.tag_id = t.id
     WHERE pt.post_id = $1`,
    [postId]
  );
  post.tags = tagsResult.rows;

  return post;
}

// GET /posts
router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 10));
    const offset = (page - 1) * limit;
    const sort = req.query.sort || 'published_at';
    const allowedSorts = ['published_at', 'created_at', 'updated_at', 'view_count', 'comment_count'];
    const sortColumn = allowedSorts.includes(sort) ? sort : 'published_at';

    const isAdmin = req.user && req.user.role === 'admin';

    const conditions = [];
    const params = [];

    if (!isAdmin) {
      conditions.push(`p.status = 'published'`);
    } else if (req.query.status) {
      params.push(req.query.status);
      conditions.push(`p.status = $${params.length}`);
    }

    if (req.query.category) {
      params.push(req.query.category);
      conditions.push(`c.slug = $${params.length}`);
    }

    if (req.query.author) {
      params.push(parseInt(req.query.author));
      conditions.push(`p.author_id = $${params.length}`);
    }

    if (req.query.tag) {
      params.push(req.query.tag);
      conditions.push(
        `p.id IN (SELECT pt.post_id FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE t.slug = $${params.length})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countResult = await pool.query(
      `SELECT COUNT(*) AS total
       FROM posts p
       LEFT JOIN categories c ON p.category_id = c.id
       ${whereClause}`,
      params
    );
    const total = parseInt(countResult.rows[0].total);

    params.push(limit);
    params.push(offset);

    const postsResult = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM posts p
       LEFT JOIN categories c ON p.category_id = c.id
       ${whereClause}
       ORDER BY p.${sortColumn} DESC NULLS LAST
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const postIds = postsResult.rows.map((p) => p.id);
    let tagsByPost = {};

    if (postIds.length > 0) {
      const tagsResult = await pool.query(
        `SELECT pt.post_id, t.id, t.name, t.slug
         FROM post_tags pt
         JOIN tags t ON t.id = pt.tag_id
         WHERE pt.post_id = ANY($1)`,
        [postIds]
      );
      for (const row of tagsResult.rows) {
        if (!tagsByPost[row.post_id]) tagsByPost[row.post_id] = [];
        tagsByPost[row.post_id].push({ id: row.id, name: row.name, slug: row.slug });
      }
    }

    const posts = postsResult.rows.map((p) => ({
      ...p,
      tags: tagsByPost[p.id] || [],
    }));

    res.json({
      data: posts,
      meta: { total, page, limit },
    });
  } catch (err) {
    console.error('GET /posts error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /posts/slug/:slug
router.get('/slug/:slug', async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query(
      `UPDATE posts SET view_count = view_count + 1 WHERE slug = $1`,
      [req.params.slug]
    );

    const postResult = await client.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM posts p
       LEFT JOIN categories c ON p.category_id = c.id
       WHERE p.slug = $1`,
      [req.params.slug]
    );

    if (postResult.rows.length === 0) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const post = postResult.rows[0];
    const tagsResult = await client.query(
      `SELECT t.id, t.name, t.slug FROM tags t JOIN post_tags pt ON pt.tag_id = t.id WHERE pt.post_id = $1`,
      [post.id]
    );
    post.tags = tagsResult.rows;

    res.json({ data: post });
  } catch (err) {
    console.error('GET /posts/slug/:slug error:', err);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

// GET /posts/:id
router.get('/:id', async (req, res) => {
  const client = await pool.connect();
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid post ID' });

    await client.query(
      `UPDATE posts SET view_count = view_count + 1 WHERE id = $1`,
      [id]
    );

    const post = await getPostWithDetails(client, id);
    if (!post) return res.status(404).json({ error: 'Post not found' });

    res.json({ data: post });
  } catch (err) {
    console.error('GET /posts/:id error:', err);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

// POST /posts
router.post('/', authenticate, async (req, res) => {
  const client = await pool.connect();
  try {
    const { title, content, excerpt, category_id, tag_ids, status, featured_image_url } = req.body;

    if (!title || !content) {
      return res.status(400).json({ error: 'title and content are required' });
    }

    const baseSlug = makeSlug(title);
    let slug = baseSlug;
    let suffix = 0;

    // Ensure slug uniqueness
    while (true) {
      const existing = await client.query('SELECT id FROM posts WHERE slug = $1', [slug]);
      if (existing.rows.length === 0) break;
      suffix++;
      slug = `${baseSlug}-${suffix}`;
    }

    const postStatus = status || 'draft';
    const publishedAt = postStatus === 'published' ? new Date() : null;

    const insertResult = await client.query(
      `INSERT INTO posts (title, slug, content, excerpt, author_id, author_name, category_id, status, featured_image_url, published_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        title,
        slug,
        content,
        excerpt || null,
        req.user.id,
        req.user.username,
        category_id || null,
        postStatus,
        featured_image_url || null,
        publishedAt,
      ]
    );

    const post = insertResult.rows[0];

    if (Array.isArray(tag_ids) && tag_ids.length > 0) {
      for (const tagId of tag_ids) {
        await client.query(
          `INSERT INTO post_tags (post_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [post.id, tagId]
        );
      }
    }

    const fullPost = await getPostWithDetails(client, post.id);

    // Get category name for RabbitMQ message
    let categoryName = null;
    if (fullPost.category_id) {
      const catResult = await client.query('SELECT name FROM categories WHERE id = $1', [fullPost.category_id]);
      categoryName = catResult.rows[0]?.name || null;
    }

    publish('post.created', {
      id: fullPost.id,
      title: fullPost.title,
      content: fullPost.content,
      excerpt: fullPost.excerpt,
      author_id: fullPost.author_id,
      author_name: fullPost.author_name,
      slug: fullPost.slug,
      status: fullPost.status,
      category_name: categoryName,
      published_at: fullPost.published_at,
    });

    res.status(201).json({ data: fullPost });
  } catch (err) {
    console.error('POST /posts error:', err);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

// PUT /posts/:id
router.put('/:id', authenticate, async (req, res) => {
  const client = await pool.connect();
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid post ID' });

    const existing = await client.query('SELECT * FROM posts WHERE id = $1', [id]);
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Post not found' });

    const post = existing.rows[0];
    const isAdmin = req.user.role === 'admin';
    const isOwner = post.author_id === req.user.id;

    if (!isAdmin && !isOwner) {
      return res.status(403).json({ error: 'Forbidden: not owner or admin' });
    }

    const { title, content, excerpt, category_id, tag_ids, status, featured_image_url } = req.body;

    const newTitle = title !== undefined ? title : post.title;
    const newContent = content !== undefined ? content : post.content;
    const newExcerpt = excerpt !== undefined ? excerpt : post.excerpt;
    const newCategoryId = category_id !== undefined ? category_id : post.category_id;
    const newStatus = status !== undefined ? status : post.status;
    const newFeaturedImageUrl = featured_image_url !== undefined ? featured_image_url : post.featured_image_url;

    let newPublishedAt = post.published_at;
    if (newStatus === 'published' && post.published_at === null) {
      newPublishedAt = new Date();
    }

    let newSlug = post.slug;
    if (title && title !== post.title) {
      const baseSlug = makeSlug(title);
      newSlug = baseSlug;
      let suffix = 0;
      while (true) {
        const slugCheck = await client.query(
          'SELECT id FROM posts WHERE slug = $1 AND id != $2',
          [newSlug, id]
        );
        if (slugCheck.rows.length === 0) break;
        suffix++;
        newSlug = `${baseSlug}-${suffix}`;
      }
    }

    await client.query(
      `UPDATE posts SET
        title = $1, slug = $2, content = $3, excerpt = $4,
        category_id = $5, status = $6, featured_image_url = $7,
        published_at = $8, updated_at = NOW()
       WHERE id = $9`,
      [newTitle, newSlug, newContent, newExcerpt, newCategoryId, newStatus, newFeaturedImageUrl, newPublishedAt, id]
    );

    if (Array.isArray(tag_ids)) {
      await client.query('DELETE FROM post_tags WHERE post_id = $1', [id]);
      for (const tagId of tag_ids) {
        await client.query(
          `INSERT INTO post_tags (post_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [id, tagId]
        );
      }
    }

    const fullPost = await getPostWithDetails(client, id);

    let categoryName = null;
    if (fullPost.category_id) {
      const catResult = await client.query('SELECT name FROM categories WHERE id = $1', [fullPost.category_id]);
      categoryName = catResult.rows[0]?.name || null;
    }

    publish('post.updated', {
      id: fullPost.id,
      title: fullPost.title,
      content: fullPost.content,
      excerpt: fullPost.excerpt,
      author_id: fullPost.author_id,
      author_name: fullPost.author_name,
      slug: fullPost.slug,
      status: fullPost.status,
      category_name: categoryName,
      published_at: fullPost.published_at,
    });

    res.json({ data: fullPost });
  } catch (err) {
    console.error('PUT /posts/:id error:', err);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

// DELETE /posts/:id
router.delete('/:id', authenticate, async (req, res) => {
  const client = await pool.connect();
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid post ID' });

    const existing = await client.query('SELECT * FROM posts WHERE id = $1', [id]);
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Post not found' });

    const post = existing.rows[0];
    const isAdmin = req.user.role === 'admin';
    const isOwner = post.author_id === req.user.id;

    if (!isAdmin && !isOwner) {
      return res.status(403).json({ error: 'Forbidden: not owner or admin' });
    }

    await client.query('DELETE FROM posts WHERE id = $1', [id]);

    publish('post.deleted', { post_id: id });

    res.json({ data: { message: 'Post deleted successfully' } });
  } catch (err) {
    console.error('DELETE /posts/:id error:', err);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

// PUT /posts/:id/increment-comment-count (internal endpoint)
router.put('/:id/increment-comment-count', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid post ID' });

    const result = await pool.query(
      `UPDATE posts SET comment_count = comment_count + 1 WHERE id = $1 RETURNING id, comment_count`,
      [id]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Post not found' });

    res.json({ data: result.rows[0] });
  } catch (err) {
    console.error('PUT /posts/:id/increment-comment-count error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
