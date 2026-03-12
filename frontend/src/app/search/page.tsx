import type { Metadata } from 'next';
import Link from 'next/link';
import { search } from '@/lib/api';
import PostCard from '@/components/PostCard';
import SearchBar from '@/components/SearchBar';

interface SearchPageProps {
  searchParams: {
    q?: string;
    page?: string;
  };
}

export function generateMetadata({ searchParams }: SearchPageProps): Metadata {
  const q = searchParams.q ?? '';
  return {
    title: q ? `Search: "${q}"` : 'Search',
    description: q ? `Search results for "${q}"` : 'Search posts',
  };
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const query = (searchParams.q ?? '').trim();
  const page = parseInt(searchParams.page ?? '1', 10) || 1;

  let results: Awaited<ReturnType<typeof search>>['data'] = [];
  let meta = { total: 0, page: 1, limit: 10 };
  let fetchError: string | null = null;

  if (query) {
    try {
      const res = await search(query, page);
      results = res.data;
      meta = res.meta;
    } catch (err) {
      fetchError = err instanceof Error ? err.message : 'Search failed';
    }
  }

  const totalPages = Math.ceil(meta.total / meta.limit);

  function buildUrl(newPage: number) {
    const params = new URLSearchParams({ q: query });
    if (newPage > 1) params.set('page', String(newPage));
    return `/search?${params.toString()}`;
  }

  return (
    <div className="container">
      <div className="page-header">
        <h1>Search Posts</h1>
        {query && (
          <p>
            {fetchError
              ? 'Search unavailable'
              : `${meta.total} result${meta.total !== 1 ? 's' : ''} for &ldquo;${query}&rdquo;`}
          </p>
        )}
      </div>

      {/* Search form */}
      <div style={{ maxWidth: '600px', marginBottom: '2rem' }}>
        <SearchBar defaultValue={query} placeholder="Search posts..." />
      </div>

      {!query ? (
        <div className="empty-state">
          <h3>Enter a search term above</h3>
          <p>Search through all published posts by title, content, or excerpt.</p>
        </div>
      ) : fetchError ? (
        <div className="alert alert-error">
          <strong>Search error:</strong> {fetchError}
        </div>
      ) : results.length === 0 ? (
        <div className="empty-state">
          <h3>No results found</h3>
          <p>
            No posts match &ldquo;{query}&rdquo;. Try different keywords or{' '}
            <Link href="/">browse all posts</Link>.
          </p>
        </div>
      ) : (
        <>
          <div className="posts-grid">
            {results.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>

          {totalPages > 1 && (
            <nav className="pagination" aria-label="Search results pagination">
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
  );
}
