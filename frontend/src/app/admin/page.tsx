'use client';

import { useState, useEffect, FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { getPosts, createPost, updatePost, deletePost, getCategories } from '@/lib/api';
import type { Post, Category } from '@/types';

type PostStatus = 'draft' | 'published';

interface PostFormData {
  title: string;
  content: string;
  excerpt: string;
  category_id: string;
  status: PostStatus;
  tags: string;
}

const EMPTY_FORM: PostFormData = {
  title: '',
  content: '',
  excerpt: '',
  category_id: '',
  status: 'draft',
  tags: '',
};

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function AdminPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, token, user } = useAuth();

  const [posts, setPosts] = useState<Post[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [postsError, setPostsError] = useState<string | null>(null);

  // Form state
  const [form, setForm] = useState<PostFormData>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [formLoading, setFormLoading] = useState(false);

  // Delete confirmation
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [isAuthenticated, isLoading, router]);

  useEffect(() => {
    if (isAuthenticated && token) {
      loadData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, token]);

  async function loadData() {
    setLoadingPosts(true);
    setPostsError(null);
    try {
      const [postsRes, catsRes] = await Promise.all([
        getPosts({ limit: 50, author_id: user?.id }),
        getCategories(),
      ]);
      setPosts(postsRes.data);
      setCategories(catsRes);
    } catch (err) {
      setPostsError(err instanceof Error ? err.message : 'Failed to load data');
    } finally {
      setLoadingPosts(false);
    }
  }

  function handleFieldChange(
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function handleEdit(post: Post) {
    setEditingId(post.id);
    setForm({
      title: post.title,
      content: post.content,
      excerpt: post.excerpt || '',
      category_id: post.category_id ? String(post.category_id) : '',
      status: post.status === 'published' ? 'published' : 'draft',
      tags: post.tags ? post.tags.map((t) => t.name).join(', ') : '',
    });
    setFormError(null);
    setFormSuccess(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleCancelEdit() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormSuccess(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!form.title.trim()) {
      setFormError('Post title is required.');
      return;
    }
    if (!form.content.trim()) {
      setFormError('Post content is required.');
      return;
    }
    if (!token) {
      setFormError('You must be logged in.');
      return;
    }

    setFormLoading(true);
    try {
      const tagsArray = form.tags
        ? form.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [];

      const payload = {
        title: form.title.trim(),
        content: form.content.trim(),
        excerpt: form.excerpt.trim(),
        category_id: form.category_id ? parseInt(form.category_id, 10) : null,
        status: form.status,
        tags: tagsArray,
      };

      if (editingId) {
        await updatePost(editingId, payload, token);
        setFormSuccess('Post updated successfully!');
      } else {
        await createPost(payload, token);
        setFormSuccess('Post created successfully!');
      }

      setForm(EMPTY_FORM);
      setEditingId(null);
      await loadData();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to save post.'
      );
    } finally {
      setFormLoading(false);
    }
  }

  async function handleDelete(postId: number) {
    if (!token) return;
    setDeletingId(postId);
    try {
      await deletePost(postId, token);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      if (editingId === postId) {
        handleCancelEdit();
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete post.');
    } finally {
      setDeletingId(null);
    }
  }

  if (isLoading) {
    return (
      <div className="container">
        <div className="loading-state">Loading&hellip;</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="container admin-page">
      <div className="admin-header">
        <h1>Admin Dashboard</h1>
        <p style={{ color: 'var(--color-text-secondary)' }}>
          Manage your posts, {user?.display_name || user?.username}.
        </p>
      </div>

      <div className="admin-grid">
        {/* Create / Edit Form */}
        <div className="admin-panel">
          <h2>{editingId ? 'Edit Post' : 'Create New Post'}</h2>

          {formError && <div className="alert alert-error">{formError}</div>}
          {formSuccess && <div className="alert alert-success">{formSuccess}</div>}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label htmlFor="title">
                Title <span className="required">*</span>
              </label>
              <input
                id="title"
                name="title"
                type="text"
                className="form-control"
                value={form.title}
                onChange={handleFieldChange}
                placeholder="Post title"
                required
                disabled={formLoading}
              />
            </div>

            <div className="form-group">
              <label htmlFor="excerpt">Excerpt</label>
              <textarea
                id="excerpt"
                name="excerpt"
                className="form-control"
                value={form.excerpt}
                onChange={handleFieldChange}
                placeholder="Brief summary of the post..."
                rows={2}
                disabled={formLoading}
                style={{ minHeight: '60px' }}
              />
            </div>

            <div className="form-group">
              <label htmlFor="content">
                Content <span className="required">*</span>
              </label>
              <textarea
                id="content"
                name="content"
                className="form-control"
                value={form.content}
                onChange={handleFieldChange}
                placeholder="Write your post content here... HTML is supported."
                rows={12}
                required
                disabled={formLoading}
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="category_id">Category</label>
                <select
                  id="category_id"
                  name="category_id"
                  className="form-control"
                  value={form.category_id}
                  onChange={handleFieldChange}
                  disabled={formLoading}
                >
                  <option value="">— No category —</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={String(cat.id)}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="status">Status</label>
                <select
                  id="status"
                  name="status"
                  className="form-control"
                  value={form.status}
                  onChange={handleFieldChange}
                  disabled={formLoading}
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="tags">Tags</label>
              <input
                id="tags"
                name="tags"
                type="text"
                className="form-control"
                value={form.tags}
                onChange={handleFieldChange}
                placeholder="tag1, tag2, tag3 (comma separated)"
                disabled={formLoading}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={formLoading}
              >
                {formLoading
                  ? 'Saving...'
                  : editingId
                  ? 'Update Post'
                  : 'Create Post'}
              </button>

              {editingId && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleCancelEdit}
                  disabled={formLoading}
                >
                  Cancel Edit
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Posts List */}
        <div className="admin-panel">
          <h2>Your Posts</h2>

          {postsError && (
            <div className="alert alert-error">{postsError}</div>
          )}

          {loadingPosts ? (
            <div className="loading-state" style={{ padding: '2rem 0' }}>
              Loading posts&hellip;
            </div>
          ) : posts.length === 0 ? (
            <div className="empty-state" style={{ padding: '2rem 0' }}>
              <p>You haven&apos;t created any posts yet.</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="posts-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Status</th>
                    <th>Date</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {posts.map((post) => (
                    <tr key={post.id}>
                      <td>
                        <Link
                          href={`/post/${post.slug}`}
                          style={{ fontWeight: 500 }}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {post.title}
                        </Link>
                      </td>
                      <td>
                        <span
                          className={`status-badge ${
                            post.status === 'published'
                              ? 'status-published'
                              : 'status-draft'
                          }`}
                        >
                          {post.status}
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {formatDate(post.published_at || post.created_at)}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleEdit(post)}
                            disabled={deletingId === post.id}
                          >
                            Edit
                          </button>
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Delete "${post.title}"? This cannot be undone.`
                                )
                              ) {
                                handleDelete(post.id);
                              }
                            }}
                            disabled={deletingId === post.id}
                          >
                            {deletingId === post.id ? '...' : 'Delete'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
