const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'comments',
  user: process.env.DB_USER || 'comment_svc',
  password: process.env.DB_PASSWORD || 'comment_pass',
});

async function connectWithRetry(retries = 15, delay = 2000) {
  for (let i = 0; i < retries; i++) {
    try {
      await pool.query('SELECT 1');
      console.log('Connected to database');
      return;
    } catch (err) {
      console.log(`DB not ready (${i + 1}/${retries}): ${err.message}`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw new Error('Failed to connect to database');
}

module.exports = { pool, connectWithRetry };
