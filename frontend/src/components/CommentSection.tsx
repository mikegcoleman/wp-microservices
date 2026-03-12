'use client';

import { useState, useEffect, FormEvent } from 'react';
import { getComments, createComment } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import type { Comment, Meta } from '@/types';

interface CommentSectionProps {
  postId: number;
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

function buildThreadedComments(comments: Comment[]): Comment[] {
  const map = new Map<number, Comment>();
  const roots: Comment[] = [];

  comments.forEach((c) => {
    map.set(c.id, { ...c, replies: [] });
  });

  map.forEach((comment) => {
    if (comment.parent_id && map.has(comment.parent_id)) {
      const parent = map.get(comment.parent_id)!;
      parent.replies = parent.replies || [];
      parent.replies.push(comment);
    } else {
      roots.push(comment);
    }
  });

  return roots;
}

interface CommentItemProps {
  comment: Comment;
  onReply: (parentId: number, parentName: string) => void;
  depth?: number;
}

function CommentItem({ comment, onReply, depth = 0 }: CommentItemProps) {
  return (
    <li className="comment">
      <div className="comment-avatar">
        {getInitials(comment.author_name)}
      </div>
      <div className="comment-body">
        <div className="comment-header">
          <span className="comment-author-name">{comment.author_name}</span>
          <time className="comment-date" dateTime={comment.created_at}>
            {formatDate(comment.created_at)}
          </time>
        </div>
        <div
          className="comment-content"
          dangerouslySetInnerHTML={{ __html: comment.content.replace(/\n/g, '<br/>') }}
        />
        {depth < 2 && (
          <button
            className="reply-btn"
            onClick={() => onReply(comment.id, comment.author_name)}
          >
            Reply
          </button>
        )}
        {comment.replies && comment.replies.length > 0 && (
          <ul className="comment-replies">
            {comment.replies.map((reply) => (
              <CommentItem
                key={reply.id}
                comment={reply}
                onReply={onReply}
                depth={depth + 1}
              />
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

export default function CommentSection({ postId }: CommentSectionProps) {
  const { isAuthenticated, user, token } = useAuth();

  const [comments, setComments] = useState<Comment[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [replyToId, setReplyToId] = useState<number | null>(null);
  const [replyToName, setReplyToName] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    loadComments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId]);

  async function loadComments() {
    try {
      setLoading(true);
      setError(null);
      const res = await getComments(postId);
      setComments(res.data);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load comments');
    } finally {
      setLoading(false);
    }
  }

  function handleReply(parentId: number, parentName: string) {
    setReplyToId(parentId);
    setReplyToName(parentName);
    setSubmitSuccess(false);
    setSubmitError(null);
    // Scroll to form
    document.getElementById('comment-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function cancelReply() {
    setReplyToId(null);
    setReplyToName(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!content.trim()) return;

    if (!isAuthenticated && (!guestName.trim() || !guestEmail.trim())) {
      setSubmitError('Name and email are required for guest comments.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const data = {
        post_id: postId,
        parent_id: replyToId ?? null,
        content: content.trim(),
        ...(isAuthenticated
          ? {}
          : { author_name: guestName.trim(), author_email: guestEmail.trim() }),
      };

      const newComment = await createComment(data, token ?? undefined);

      // Refresh comment list
      await loadComments();

      setContent('');
      setGuestName('');
      setGuestEmail('');
      setReplyToId(null);
      setReplyToName(null);
      setSubmitSuccess(true);

      // If pending approval, show message
      if (newComment.status === 'pending') {
        setSubmitSuccess(true);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Failed to submit comment.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const threaded = buildThreadedComments(comments);
  const approvedComments = comments.filter((c) => c.status === 'approved');

  return (
    <section className="comments-section" id="comments">
      <h2>
        {approvedComments.length > 0
          ? `${approvedComments.length} Comment${approvedComments.length !== 1 ? 's' : ''}`
          : 'Comments'}
      </h2>

      {loading ? (
        <div className="loading-state">Loading comments&hellip;</div>
      ) : error ? (
        <div className="alert alert-error">{error}</div>
      ) : threaded.length === 0 ? (
        <div className="empty-state">
          <p>No comments yet. Be the first to comment!</p>
        </div>
      ) : (
        <ul className="comment-list">
          {threaded.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              onReply={handleReply}
            />
          ))}
        </ul>
      )}

      {/* Comment Form */}
      <div className="comment-form-wrap" id="comment-form">
        <h3>
          {replyToName ? `Replying to ${replyToName}` : 'Leave a Comment'}
        </h3>

        {replyToName && (
          <div style={{ marginBottom: '1rem' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={cancelReply}
            >
              &times; Cancel reply
            </button>
          </div>
        )}

        {submitSuccess && (
          <div className="alert alert-success">
            Your comment has been submitted.
            {!isAuthenticated && ' It will appear after moderation.'}
          </div>
        )}

        {submitError && (
          <div className="alert alert-error">{submitError}</div>
        )}

        <form onSubmit={handleSubmit}>
          {!isAuthenticated && (
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="guest-name">
                  Name <span className="required">*</span>
                </label>
                <input
                  id="guest-name"
                  type="text"
                  className="form-control"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Your name"
                  required
                  disabled={submitting}
                />
              </div>
              <div className="form-group">
                <label htmlFor="guest-email">
                  Email <span className="required">*</span>
                </label>
                <input
                  id="guest-email"
                  type="email"
                  className="form-control"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="your@email.com"
                  required
                  disabled={submitting}
                />
              </div>
            </div>
          )}

          {isAuthenticated && user && (
            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>
              Commenting as <strong>{user.display_name || user.username}</strong>
            </p>
          )}

          <div className="form-group">
            <label htmlFor="comment-content">
              Comment <span className="required">*</span>
            </label>
            <textarea
              id="comment-content"
              className="form-control"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your comment here..."
              rows={4}
              required
              disabled={submitting}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || !content.trim()}
          >
            {submitting ? 'Posting...' : 'Post Comment'}
          </button>
        </form>
      </div>
    </section>
  );
}
