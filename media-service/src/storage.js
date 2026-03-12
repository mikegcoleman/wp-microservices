const Minio = require('minio');

const client = new Minio.Client({
  endPoint: process.env.MINIO_ENDPOINT || 'localhost',
  port: parseInt(process.env.MINIO_PORT || '9000'),
  useSSL: process.env.MINIO_USE_SSL === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY || 'minioadmin',
  secretKey: process.env.MINIO_SECRET_KEY || 'minioadmin',
});

const BUCKET = process.env.MINIO_BUCKET || 'wordpress-media';

async function ensureBucket(retries = 15, delay = 2000) {
  for (let i = 0; i < retries; i++) {
    try {
      const exists = await client.bucketExists(BUCKET);
      if (!exists) {
        await client.makeBucket(BUCKET, 'us-east-1');
        console.log(`Bucket '${BUCKET}' created`);
      } else {
        console.log(`Bucket '${BUCKET}' already exists`);
      }

      // Set anonymous read policy so uploaded files are publicly accessible
      const policy = JSON.stringify({
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: { AWS: ['*'] },
            Action: ['s3:GetObject'],
            Resource: [`arn:aws:s3:::${BUCKET}/*`],
          },
        ],
      });
      await client.setBucketPolicy(BUCKET, policy);
      console.log(`Bucket policy set for '${BUCKET}'`);
      return;
    } catch (err) {
      console.log(`MinIO not ready (${i + 1}/${retries}): ${err.message}`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw new Error('Failed to connect to MinIO and ensure bucket');
}

async function uploadFile(objectKey, buffer, mimeType, size) {
  const metaData = {
    'Content-Type': mimeType,
    'Content-Length': size,
  };
  await client.putObject(BUCKET, objectKey, buffer, size, metaData);
}

async function deleteFile(objectKey) {
  await client.removeObject(BUCKET, objectKey);
}

function getPublicUrl(objectKey) {
  const endpoint = process.env.MINIO_ENDPOINT || 'localhost';
  const port = parseInt(process.env.MINIO_PORT || '9000');
  const useSSL = process.env.MINIO_USE_SSL === 'true';
  const protocol = useSSL ? 'https' : 'http';
  return `${protocol}://${endpoint}:${port}/${BUCKET}/${objectKey}`;
}

module.exports = { ensureBucket, uploadFile, deleteFile, getPublicUrl, BUCKET };
