import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getPost } from '@/lib/api';
import CommentSection from '@/components/CommentSection';

interface PostPageProps {
  params: { slug: string };
}

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  try {
    const post = await getPost(params.slug);
    return {
      title: post.title,
      description: post.excerpt || post.title,
      openGraph: {
        title: post.title,
        description: post.excerpt || post.title,
        images: post.featured_image_url ? [{ url: post.featured_image_url }] : [],
        type: 'article',
        publishedTime: post.published_at ?? undefined,
        authors: [post.author_name],
      },
    };
  } catch {
    return { title: 'Post Not Found' };
  }
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export default async function PostPage({ params }: PostPageProps) {
  let post;
  try {
    post = await getPost(params.slug);
  } catch {
    notFound();
  }

  const displayDate = post.published_at || post.created_at;

  return (
    <div className="container">
      {/* Breadcrumb */}
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="breadcrumb-sep">/</span>
        {post.category && (
          <>
            <Link href={`/?category=${post.category.slug}`}>{post.category.name}</Link>
            <span className="breadcrumb-sep">/</span>
          </>
        )}
        <span>{post.title}</span>
      </nav>

      <div className="content-sidebar-wrap">
        <article>
          {/* Post Header */}
          <header className="post-header">
            <h1 className="post-title">{post.title}</h1>

            <div className="post-meta-bar">
              <span>
                By{' '}
                <strong>{post.author_name}</strong>
              </span>

              {displayDate && (
                <time dateTime={displayDate}>
                  {formatDate(displayDate)}
                </time>
              )}

              {post.category && (
                <span>
                  In{' '}
                  <Link href={`/?category=${post.category.slug}`}>
                    {post.category.name}
                  </Link>
                </span>
              )}

              <span title="Views">&#128065; {post.view_count} views</span>
              <span title="Comments">&#128172; {post.comment_count} comments</span>
            </div>
          </header>

          {/* Featured Image */}
          {post.featured_image_url && (
            <div className="post-featured-image">
              <Image
                src={post.featured_image_url}
                alt={post.title}
                width={1200}
                height={630}
                style={{ width: '100%', height: 'auto', objectFit: 'cover' }}
                priority
                unoptimized
              />
            </div>
          )}

          {/* Post Content */}
          <div
            className="post-content"
            dangerouslySetInnerHTML={{ __html: post.content }}
          />

          {/* Tags */}
          {post.tags && post.tags.length > 0 && (
            <div className="post-tags">
              <span className="post-tags-label">Tags:</span>
              {post.tags.map((tag) => (
                <Link
                  key={tag.id}
                  href={`/?tag=${tag.slug}`}
                  className="tag-link"
                >
                  {tag.name}
                </Link>
              ))}
            </div>
          )}

          {/* Comments */}
          <CommentSection postId={post.id} />
        </article>

        {/* Sidebar */}
        <aside className="sidebar">
          <div className="sidebar-widget">
            <h3>About This Post</h3>
            <ul>
              <li>
                <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.85rem' }}>
                  Author
                </span>
                <strong style={{ fontSize: '0.9rem' }}>{post.author_name}</strong>
              </li>
              {displayDate && (
                <li>
                  <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.85rem' }}>
                    Published
                  </span>
                  <span style={{ fontSize: '0.9rem' }}>{formatDate(displayDate)}</span>
                </li>
              )}
              {post.category && (
                <li>
                  <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.85rem' }}>
                    Category
                  </span>
                  <Link href={`/?category=${post.category.slug}`} style={{ fontSize: '0.9rem' }}>
                    {post.category.name}
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {post.tags && post.tags.length > 0 && (
            <div className="sidebar-widget">
              <h3>Tags</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {post.tags.map((tag) => (
                  <Link key={tag.id} href={`/?tag=${tag.slug}`} className="tag-link">
                    {tag.name}
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="sidebar-widget">
            <h3>Navigation</h3>
            <ul>
              <li>
                <Link href="/">&larr; Back to Posts</Link>
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
