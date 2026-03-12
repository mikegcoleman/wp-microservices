import Link from 'next/link';
import Image from 'next/image';
import type { Post, SearchResult } from '@/types';

type CardData = Post | SearchResult;

interface PostCardProps {
  post: CardData;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export default function PostCard({ post }: PostCardProps) {
  const displayDate = post.published_at || post.created_at;
  const hasImage = !!post.featured_image_url;

  return (
    <article className="post-card">
      <div className="post-card-image">
        {hasImage ? (
          <Image
            src={post.featured_image_url!}
            alt={post.title}
            width={800}
            height={450}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            unoptimized
          />
        ) : (
          <div className="post-card-image-placeholder">
            <span>&#128444;</span>
          </div>
        )}
      </div>

      <div className="post-card-body">
        <div className="post-card-meta">
          {post.category && (
            <Link
              href={`/?category=${post.category.slug}`}
              className="category-badge"
            >
              {post.category.name}
            </Link>
          )}
          {displayDate && (
            <time dateTime={displayDate} style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
              {formatDate(displayDate)}
            </time>
          )}
        </div>

        <h2 className="post-card-title">
          <Link href={`/post/${post.slug}`}>{post.title}</Link>
        </h2>

        {post.excerpt && (
          <p className="post-card-excerpt">{post.excerpt}</p>
        )}

        <div className="post-card-footer">
          <span className="post-card-author">
            By <strong>{post.author_name}</strong>
          </span>
          <div className="post-card-stats">
            {'comment_count' in post && (
              <span title="Comments">
                &#128172; {post.comment_count}
              </span>
            )}
            {'view_count' in post && (
              <span title="Views">
                &#128065; {post.view_count}
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
