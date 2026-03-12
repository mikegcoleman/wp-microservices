import Link from 'next/link';
import type { Metadata } from 'next';
import { getPosts, getCategories } from '@/lib/api';
import PostCard from '@/components/PostCard';
import SearchBar from '@/components/SearchBar';

export const metadata: Metadata = {
  title: 'Home',
};

interface HomePageProps {
  searchParams: {
    page?: string;
    category?: string;
    tag?: string;
  };
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const page = parseInt(searchParams.page ?? '1', 10) || 1;
  const category = searchParams.category;
  const tag = searchParams.tag;
  const limit = 9;

  let postsData = { data: [] as Awaited<ReturnType<typeof getPosts>>['data'], meta: { total: 0, page: 1, limit } };
  let categories: Awaited<ReturnType<typeof getCategories>> = [];
  let recentPosts: Awaited<ReturnType<typeof getPosts>>['data'] = [];
  let fetchError: string | null = null;

  try {
    const [postsResult, categoriesResult, recentResult] = await Promise.all([
      getPosts({ page, limit, category, tag, status: 'published' }),
      getCategories(),
      getPosts({ limit: 5, status: 'published' }),
    ]);
    postsData = postsResult;
    categories = categoriesResult;
    recentPosts = recentResult.data;
  } catch (err) {
    fetchError = err instanceof Error ? err.message : 'Failed to load posts';
  }

  const { data: posts, meta } = postsData;
  const totalPages = Math.ceil(meta.total / meta.limit);

  function buildUrl(newPage: number) {
    const params = new URLSearchParams();
    if (newPage > 1) params.set('page', String(newPage));
    if (category) params.set('category', category);
    if (tag) params.set('tag', tag);
    const qs = params.toString();
    return `/${qs ? `?${qs}` : ''}`;
  }

  return (
    <div className="container">
      {/* Page header when filtering */}
      {(category || tag) && (
        <div className="page-header">
          {category && <h1>Category: {category}</h1>}
          {tag && <h1>Tag: {tag}</h1>}
          <p>
            <Link href="/">&larr; Back to all posts</Link>
          </p>
        </div>
      )}

      <div className="content-sidebar-wrap">
        {/* Main content */}
        <div>
          {fetchError ? (
            <div className="alert alert-error">
              <strong>Error loading posts:</strong> {fetchError}
            </div>
          ) : posts.length === 0 ? (
            <div className="empty-state">
              <h3>No posts found</h3>
              <p>
                {category || tag
                  ? 'Try browsing a different category or check back later.'
                  : 'No posts have been published yet.'}
              </p>
            </div>
          ) : (
            <>
              <div className="posts-grid">
                {posts.map((post) => (
                  <PostCard key={post.id} post={post} />
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <nav className="pagination" aria-label="Post pagination">
                  <Link
                    href={buildUrl(page - 1)}
                    className={page <= 1 ? 'disabled' : ''}
                    aria-disabled={page <= 1}
                  >
                    &laquo;
                  </Link>

                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                    <Link
                      key={p}
                      href={buildUrl(p)}
                      className={p === page ? 'active' : ''}
                      aria-current={p === page ? 'page' : undefined}
                    >
                      {p}
                    </Link>
                  ))}

                  <Link
                    href={buildUrl(page + 1)}
                    className={page >= totalPages ? 'disabled' : ''}
                    aria-disabled={page >= totalPages}
                  >
                    &raquo;
                  </Link>
                </nav>
              )}
            </>
          )}
        </div>

        {/* Sidebar */}
        <aside className="sidebar">
          {/* Search */}
          <div className="sidebar-widget">
            <h3>Search</h3>
            <SearchBar />
          </div>

          {/* Categories */}
          {categories.length > 0 && (
            <div className="sidebar-widget">
              <h3>Categories</h3>
              <ul>
                {categories.map((cat) => (
                  <li key={cat.id}>
                    <Link href={`/?category=${cat.slug}`}>
                      <span>{cat.name}</span>
                      {cat.post_count !== undefined && (
                        <span className="sidebar-count">{cat.post_count}</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Recent Posts */}
          {recentPosts.length > 0 && (
            <div className="sidebar-widget">
              <h3>Recent Posts</h3>
              <ul>
                {recentPosts.map((post) => (
                  <li key={post.id}>
                    <Link href={`/post/${post.slug}`}>
                      <span>{post.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
