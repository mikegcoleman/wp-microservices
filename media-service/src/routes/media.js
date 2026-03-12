const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const { pool } = require('../db');
const { uploadFile, deleteFile, getPublicUrl, BUCKET } = require('../storage');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
]);

const IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
]);

// Multer: memory storage, 10 MB limit
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  },
});

// POST /media/upload — upload a file
router.post('/upload', authenticate, upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file provided' });
  }

  const file = req.file;
  const fileUuid = uuidv4();
  const ext = path.extname(file.originalname) || '';
  const safeOriginalName = path.basename(file.originalname);
  // Build a sanitised stored filename: uuid + original extension
  const storedFilename = `${fileUuid}${ext}`;
  const objectKey = `uploads/${fileUuid}/${storedFilename}`;

  let width = null;
  let height = null;
  let thumbnailUrl = null;

  try {
    // Process image metadata and thumbnail
    if (IMAGE_MIME_TYPES.has(file.mimetype)) {
      const metadata = await sharp(file.buffer).metadata();
      width = metadata.width || null;
      height = metadata.height || null;

      // Generate thumbnail (300x300, fit inside, preserve aspect ratio)
      const thumbBuffer = await sharp(file.buffer)
        .resize(300, 300, { fit: 'inside', withoutEnlargement: true })
        .toBuffer();

      const thumbKey = `uploads/${fileUuid}/thumb_${storedFilename}`;
      await uploadFile(thumbKey, thumbBuffer, file.mimetype, thumbBuffer.length);
      thumbnailUrl = getPublicUrl(thumbKey);
    }

    // Upload original file to MinIO
    await uploadFile(objectKey, file.buffer, file.mimetype, file.size);
    const url = getPublicUrl(objectKey);

    // Store metadata in PostgreSQL
    const result = await pool.query(
      `INSERT INTO media
         (uuid, filename, original_name, mime_type, size_bytes, width, height,
          bucket, object_key, url, thumbnail_url, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id, uuid, filename, original_name, mime_type, size_bytes,
                 width, height, url, thumbnail_url, created_at`,
      [
        fileUuid,
        storedFilename,
        safeOriginalName,
        file.mimetype,
        file.size,
        width,
        height,
        BUCKET,
        objectKey,
        url,
        thumbnailUrl,
        req.user.id,
      ]
    );

    const row = result.rows[0];
    return res.status(201).json({
      data: {
        id: row.id,
        uuid: row.uuid,
        url: row.url,
        thumbnail_url: row.thumbnail_url,
        filename: row.filename,
        original_name: row.original_name,
        mime_type: row.mime_type,
        size_bytes: row.size_bytes,
        width: row.width,
        height: row.height,
        created_at: row.created_at,
      },
    });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ error: 'Failed to upload file', detail: err.message });
  }
});

// GET /media — list media (own uploads, or all if admin)
router.get('/', authenticate, async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  try {
    let countQuery;
    let dataQuery;
    let params;

    if (req.user.role === 'admin') {
      countQuery = 'SELECT COUNT(*) FROM media';
      dataQuery = `SELECT id, uuid, filename, original_name, mime_type, size_bytes,
                          width, height, url, thumbnail_url, alt_text, uploaded_by, created_at
                   FROM media
                   ORDER BY created_at DESC
                   LIMIT $1 OFFSET $2`;
      params = [limit, offset];
    } else {
      countQuery = 'SELECT COUNT(*) FROM media WHERE uploaded_by = $1';
      dataQuery = `SELECT id, uuid, filename, original_name, mime_type, size_bytes,
                          width, height, url, thumbnail_url, alt_text, uploaded_by, created_at
                   FROM media
                   WHERE uploaded_by = $1
                   ORDER BY created_at DESC
                   LIMIT $2 OFFSET $3`;
      params = [req.user.id, limit, offset];
    }

    const [countResult, dataResult] = await Promise.all([
      req.user.role === 'admin'
        ? pool.query(countQuery)
        : pool.query(countQuery, [req.user.id]),
      pool.query(dataQuery, params),
    ]);

    const total = parseInt(countResult.rows[0].count);

    return res.json({
      data: dataResult.rows,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    console.error('List media error:', err);
    return res.status(500).json({ error: 'Failed to retrieve media' });
  }
});

// GET /media/:id — get media metadata by numeric ID
router.get('/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid media ID' });
  }

  try {
    const result = await pool.query(
      `SELECT id, uuid, filename, original_name, mime_type, size_bytes,
              width, height, url, thumbnail_url, alt_text, uploaded_by, created_at
       FROM media WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Media not found' });
    }

    return res.json({ data: result.rows[0] });
  } catch (err) {
    console.error('Get media error:', err);
    return res.status(500).json({ error: 'Failed to retrieve media' });
  }
});

// DELETE /media/:id — delete media (own upload or admin)
router.delete('/:id', authenticate, async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid media ID' });
  }

  try {
    // Fetch the record first to check ownership and get object keys
    const result = await pool.query(
      `SELECT id, uuid, object_key, thumbnail_url, uploaded_by FROM media WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Media not found' });
    }

    const media = result.rows[0];

    if (req.user.role !== 'admin' && media.uploaded_by !== req.user.id) {
      return res.status(403).json({ error: 'You do not have permission to delete this media' });
    }

    // Delete original from MinIO
    try {
      await deleteFile(media.object_key);
    } catch (err) {
      console.warn(`Failed to delete object ${media.object_key} from MinIO:`, err.message);
    }

    // Delete thumbnail from MinIO if it exists
    if (media.thumbnail_url) {
      // Derive thumbnail object key from the original key
      const dir = path.dirname(media.object_key);
      const basename = path.basename(media.object_key);
      const thumbKey = `${dir}/thumb_${basename}`;
      try {
        await deleteFile(thumbKey);
      } catch (err) {
        console.warn(`Failed to delete thumbnail ${thumbKey} from MinIO:`, err.message);
      }
    }

    // Remove from DB
    await pool.query('DELETE FROM media WHERE id = $1', [id]);

    return res.json({ message: 'Media deleted successfully' });
  } catch (err) {
    console.error('Delete media error:', err);
    return res.status(500).json({ error: 'Failed to delete media' });
  }
});

// GET /media/:uuid/info — get media info by UUID (public, used by other services)
router.get('/:uuid/info', async (req, res) => {
  const { uuid } = req.params;

  // Basic UUID format validation
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!UUID_RE.test(uuid)) {
    return res.status(400).json({ error: 'Invalid UUID format' });
  }

  try {
    const result = await pool.query(
      `SELECT id, uuid, filename, original_name, mime_type, size_bytes,
              width, height, url, thumbnail_url, alt_text, uploaded_by, created_at
       FROM media WHERE uuid = $1`,
      [uuid]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Media not found' });
    }

    return res.json({ data: result.rows[0] });
  } catch (err) {
    console.error('Get media by UUID error:', err);
    return res.status(500).json({ error: 'Failed to retrieve media' });
  }
});

// Multer error handler
router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'File too large. Maximum size is 10 MB.' });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }
  if (err && err.message && err.message.startsWith('Unsupported file type')) {
    return res.status(415).json({ error: err.message });
  }
  next(err);
});

module.exports = router;
