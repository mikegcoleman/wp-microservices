# WordPress Microservices Project

## Project Overview

A WordPress clone rebuilt as microservices, demonstrating the **Strangler Fig pattern** for zero-downtime migration from a WordPress monolith to distributed services.

## Architecture

```
api-gateway (nginx :80)
        |
user-service :3001  →  user-db (PostgreSQL)
post-service :3002  →  post-db (PostgreSQL)
comment-service :3003  →  comment-db (PostgreSQL)
media-service :3004  →  media-db (PostgreSQL) + MinIO
search-service :3005  →  search-db (PostgreSQL)
frontend :3000  →  Next.js 14 (TypeScript)

RabbitMQ: post-service publishes events → search-service + comment-service consume
```

All backend services are **Node.js 20 / Express 4**. Database-per-service isolation pattern throughout.

## Running the Project

```bash
# Setup
cp .env.example .env

# Start microservices stack
docker compose up --build

# Start with WordPress monolith (Strangler Fig demo)
docker compose -f docker-compose.yml -f docker-compose.demo.yml up --build
```

**Access:**
- App: http://localhost (via nginx)
- RabbitMQ UI: http://localhost:15672 (guest/guest)
- MinIO Console: http://localhost:9001 (minioadmin/minioadmin)
- WordPress (demo only): http://localhost:8080

**Default app login:** admin@example.com / admin123

## Service Ports

| Service | Port |
|---------|------|
| api-gateway | 80 |
| frontend | 3000 |
| user-service | 3001 |
| post-service | 3002 |
| comment-service | 3003 |
| media-service | 3004 |
| search-service | 3005 |

## Key Files Per Service

Each microservice follows the same structure:
- `Dockerfile` — Node 20 Alpine, npm ci, expose port
- `init.sql` — Schema + seed data (auto-run by PostgreSQL on first start)
- `src/index.js` — Express setup, DB connection, port binding
- `src/db.js` — PostgreSQL connection pool with retry (15 attempts, 2s delay)
- `src/routes/` — Endpoint handlers
- `src/middleware/auth.js` — JWT verification middleware

## Infrastructure

- **PostgreSQL 16** — 5 isolated instances (one per service)
- **RabbitMQ 3** — Topic exchange named `wordpress`; routing keys: `post.created`, `post.updated`, `post.deleted`
- **MinIO** — S3-compatible storage; bucket: `wordpress-media`
- **Redis 7** — Configured but unused in current implementation
- **Nginx Alpine** — API gateway with URL rewriting (`/api/posts/` → post-service `/posts`)

## API Gateway Routing

`api-gateway/nginx.conf` routes:
- `/api/auth/`, `/api/users/` → user-service
- `/api/posts/`, `/api/categories/`, `/api/tags/` → post-service
- `/api/comments/` → comment-service
- `/api/media/` → media-service
- `/api/search/` → search-service
- `/health/{service}` → direct health checks
- `/` → frontend

CORS is handled at the gateway level (wildcard origin).

## WordPress Plugin (Strangler Fig Demo)

`wordpress-plugin/microservices-bridge.php` enables phased migration:

**Comments (4 phases):**
- Phase 0: WordPress native
- Phase 1: Dual-write (WordPress + microservice)
- Phase 2: Read from microservice, write to both
- Phase 3: Microservice only

**Search (3 phases):**
- Phase 0: MySQL LIKE
- Phase 1: Dual-index (WP serves results, microservice indexed)
- Phase 2: PostgreSQL tsvector full-text search

## Search Implementation

`search-service` uses PostgreSQL `tsvector` with weighted fields:
- Title: weight A, Excerpt: B, Content: C, Author: D
- GIN index on `search_vector` column
- Trigger auto-updates index on insert/update

## No Tests

There are no automated tests in this project. It's a conference demo codebase.
