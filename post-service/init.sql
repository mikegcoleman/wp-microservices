CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL,
  slug VARCHAR(110) UNIQUE NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tags (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL,
  slug VARCHAR(110) UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS posts (
  id SERIAL PRIMARY KEY,
  title VARCHAR(500) NOT NULL,
  slug VARCHAR(600) UNIQUE NOT NULL,
  content TEXT NOT NULL,
  excerpt TEXT,
  author_id INTEGER NOT NULL,
  author_name VARCHAR(100),
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  status VARCHAR(20) DEFAULT 'draft',  -- draft, published, archived
  featured_image_url TEXT,
  view_count INTEGER DEFAULT 0,
  comment_count INTEGER DEFAULT 0,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS post_tags (
  post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE,
  tag_id INTEGER REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
);

CREATE INDEX idx_posts_slug ON posts(slug);
CREATE INDEX idx_posts_status ON posts(status);
CREATE INDEX idx_posts_author_id ON posts(author_id);
CREATE INDEX idx_posts_category_id ON posts(category_id);
CREATE INDEX idx_posts_published_at ON posts(published_at DESC);

-- Seed categories
INSERT INTO categories (name, slug, description) VALUES
  ('Technology', 'technology', 'Tech articles'),
  ('Lifestyle', 'lifestyle', 'Lifestyle content'),
  ('News', 'news', 'Latest news')
ON CONFLICT DO NOTHING;

-- Seed tags
INSERT INTO tags (name, slug) VALUES
  ('wordpress', 'wordpress'),
  ('microservices', 'microservices'),
  ('docker', 'docker'),
  ('javascript', 'javascript')
ON CONFLICT DO NOTHING;

-- Seed sample post
INSERT INTO posts (title, slug, content, excerpt, author_id, author_name, category_id, status, published_at)
VALUES (
  'Welcome to WordPress Microservices',
  'welcome-to-wordpress-microservices',
  '<h2>Hello World!</h2><p>This is a WordPress clone built with microservices. Each feature is its own independent service communicating via REST APIs and RabbitMQ events.</p><p>The architecture demonstrates how a monolithic WordPress can be decomposed into smaller, independently deployable services.</p>',
  'A WordPress clone built with microservices architecture.',
  1,
  'admin',
  1,
  'published',
  NOW()
) ON CONFLICT DO NOTHING;
