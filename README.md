# WordPress Microservices

A WordPress clone rebuilt as a microservices architecture, plus a **Strangler Fig demo** that shows how to migrate the real WordPress monolith to microservices one feature at a time — without downtime.

Built as a conference talk example.

---

## Architecture

```
                        ┌─────────────────────────────────────┐
                        │         api-gateway (nginx :80)      │
                        └──┬──────┬──────┬──────┬──────┬──────┘
                           │      │      │      │      │
              ┌────────────┘  ┌───┘  ┌───┘  ┌───┘  └────────────┐
              ▼               ▼      ▼      ▼                    ▼
      user-service      post-service  comment-service   search-service   media-service
        :3001              :3002         :3003              :3005           :3004
          │                  │             │                  │               │
       user-db            post-db      comment-db         search-db       media-db
      (postgres)         (postgres)   (postgres)          (postgres)     (postgres)
                             │             │
                         RabbitMQ ─────────┘
                        (event bus)
                             │
                        search-service subscribes
                        to post.created / updated / deleted

                        frontend (Next.js :3000)
                        served through api-gateway /
```

### Services

| Service | Port | Responsibility | Database |
|---------|------|----------------|----------|
| `api-gateway` | 80 | Nginx reverse proxy, CORS, routing | — |
| `frontend` | 3000 | Next.js SSR app | — |
| `user-service` | 3001 | Registration, login, JWT auth | PostgreSQL |
| `post-service` | 3002 | Posts, categories, tags | PostgreSQL |
| `comment-service` | 3003 | Comments, threaded replies | PostgreSQL |
| `media-service` | 3004 | File uploads via MinIO | PostgreSQL + MinIO |
| `search-service` | 3005 | Full-text search (PostgreSQL tsvector) | PostgreSQL |

### Infrastructure

| Component | Purpose |
|-----------|---------|
| PostgreSQL 16 | One dedicated instance per service (database-per-service pattern) |
| RabbitMQ 3 | Async event bus — `post-service` publishes, `search-service` and `comment-service` subscribe |
| MinIO | S3-compatible object storage for media uploads |
| Redis 7 | Available for caching/sessions |

### Async Events

`post-service` publishes to the `wordpress` RabbitMQ topic exchange:

| Routing key | Consumers | Effect |
|-------------|-----------|--------|
| `post.created` | search-service | Indexes new post |
| `post.updated` | search-service | Re-indexes post |
| `post.deleted` | search-service, comment-service | Removes from index; deletes all comments |

---

## Quick Start

```bash
git clone https://github.com/<you>/wp-microservices
cd wp-microservices

cp .env.example .env          # review defaults — fine for local dev

docker compose up --build
```

Open **http://localhost** — the Next.js frontend is served through the API gateway.

**Default admin account:** `admin@example.com` / `admin123`

### Management UIs

| UI | URL | Credentials |
|----|-----|-------------|
| RabbitMQ | http://localhost:15672 | guest / guest |
| MinIO console | http://localhost:9001 | minioadmin / minioadmin |
| Health checks | http://localhost/health/{user,posts,comments,media,search} | — |

---

## API Reference

All endpoints are routed through the gateway at `http://localhost/api/`.

### Auth — `/api/auth`

```
POST /api/auth/register     { username, email, password, display_name }
POST /api/auth/login        { email, password }
GET  /api/auth/me           Authorization: Bearer <token>
```

### Posts — `/api/posts`

```
GET    /api/posts                        ?status&category&tag&author&page&limit&sort
GET    /api/posts/:id
GET    /api/posts/slug/:slug
POST   /api/posts                        Auth required
PUT    /api/posts/:id                    Auth required (owner or admin)
DELETE /api/posts/:id                    Auth required (owner or admin)
```

### Comments — `/api/comments`

```
GET    /api/comments?postId=X&page=1
POST   /api/comments                     Auth optional (guests need author_name + author_email)
PUT    /api/comments/:id                 Auth required (owner or admin)
DELETE /api/comments/:id                 Auth required (owner or admin)
```

### Media — `/api/media`

```
POST   /api/media/upload                 multipart/form-data, field: file (max 10 MB)
GET    /api/media
GET    /api/media/:id
DELETE /api/media/:id
```

### Search — `/api/search`

```
GET /api/search?q=query&page=1&limit=10
GET /api/search/suggestions?q=prefix
```

---

## Strangler Fig Demo

This repo includes a **WordPress plugin** that connects the real WordPress monolith to the microservices above, demonstrating how to extract features incrementally.

### Start the hybrid stack

```bash
docker compose -f docker-compose.yml -f docker-compose.demo.yml up --build
```

| App | URL |
|-----|-----|
| WordPress monolith | http://localhost:8080 |
| Microservices stack | http://localhost:80 |

### Setup

1. Complete the WordPress installer at http://localhost:8080
2. Go to **Plugins** and activate **Microservices Bridge**
3. Go to **Settings → Microservices**

### Migration phases

The plugin settings page lets you advance or retreat each feature independently.

#### Comments

```
Phase 0  WordPress native
         └─ Comments stored in MySQL. Microservice not involved.

Phase 1  Dual-write
         └─ Every new comment is saved to MySQL AND sent to comment-service.
            Reads still come from WordPress. Safe to roll back.

Phase 2  Read from microservice
         └─ Comment display fetched from comment-service.
            A blue banner on every post shows which system is serving.
            Writes still dual.

Phase 3  Microservice only  ← the cutover
         └─ Form POST intercepted before WordPress processes it.
            comment-service is the system of record.
            WordPress MySQL is never touched.
```

#### Search

```
Phase 0  WordPress native MySQL LIKE search
         └─ Full table scans, no relevance ranking.

Phase 1  Dual-index
         └─ Posts indexed in search-service on save/delete.
            Use "Sync All Posts" button to back-fill existing content.
            Search results still served by WordPress.

Phase 2  Microservice search  ← the cutover
         └─ Queries answered by search-service using PostgreSQL full-text
            search with tf-idf relevance ranking.
            WordPress fetches matching posts by ID and renders them normally.
```

### What makes this a good talk demo

- **No downtime** — WordPress stays up through every phase transition
- **Instant rollback** — slide the phase back and WordPress takes over again
- **Graceful degradation** — if a microservice is unreachable, the plugin falls back to WordPress automatically
- **Visual indicators** — a footer banner shows which system handled each request, so the audience can see the transition happen live

---

## Project Structure

```
wp-microservices/
├── docker-compose.yml          # Microservices stack
├── docker-compose.demo.yml     # Adds WordPress monolith for Strangler Fig demo
├── .env.example
│
├── api-gateway/                # Nginx reverse proxy
│   ├── Dockerfile
│   └── nginx.conf
│
├── user-service/               # Auth & user management (Node.js/Express)
├── post-service/               # Posts, categories, tags (Node.js/Express)
├── comment-service/            # Comments (Node.js/Express)
├── media-service/              # File uploads via MinIO (Node.js/Express)
├── search-service/             # Full-text search (Node.js/Express)
│
├── frontend/                   # Next.js 14 SSR app
│   └── src/
│       ├── app/                # App Router pages
│       ├── components/
│       ├── context/            # AuthContext
│       └── lib/api.ts          # API client
│
└── wordpress-plugin/           # Strangler Fig integration plugin
    ├── microservices-bridge.php
    └── includes/
        ├── admin.php           # Settings page + phase controls
        ├── comments.php        # Comment migration (phases 0–3)
        └── search.php          # Search migration (phases 0–2)
```

Each service follows the same pattern:
- Own `Dockerfile` (Node 20 Alpine)
- Own `package.json`
- Own PostgreSQL database with `init.sql` seeded on first boot
- DB and RabbitMQ connections with automatic retry on startup
- `GET /health` endpoint

---

## Key Design Decisions

**Database per service** — each service has its own PostgreSQL instance. No shared schemas, no cross-service JOINs. Services communicate via API calls or events.

**JWT verified locally** — every service holds the shared `JWT_SECRET` and verifies tokens without calling `user-service`. Avoids a network hop and a single point of failure on every authenticated request.

**Event-driven indexing** — `search-service` never calls `post-service`. It maintains its own read-optimized index built purely from RabbitMQ events. This is the CQRS pattern.

**Graceful degradation** — the WordPress plugin always falls back to native WordPress behavior if a microservice is unreachable. Zero risk of a microservice outage taking down the monolith during migration.
