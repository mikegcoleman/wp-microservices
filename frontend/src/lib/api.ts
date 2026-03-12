import type {
  Post,
  Comment,
  Category,
  User,
  Meta,
  SearchResult,
  RegisterData,
  CreatePostData,
  CreateCommentData,
} from '@/types';

// Determine base URL depending on execution environment
function getBaseUrl(): string {
  // Server-side rendering: use internal Docker network URL
  if (typeof window === 'undefined') {
    const gatewayUrl = process.env.API_GATEWAY_URL || 'http://api-gateway';
    return `${gatewayUrl}/api`;
  }
  // Client-side: use relative URL (goes through nginx rewrite)
  return '/api';
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const baseUrl = getBaseUrl();
  const url = `${baseUrl}${path}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
    // Disable Next.js cache for dynamic data by default
    cache: options.cache ?? 'no-store',
  });

  if (!response.ok) {
    let errorMessage = `HTTP error ${response.status}`;
    try {
      const errorBody = await response.json();
      errorMessage = errorBody.error || errorMessage;
    } catch {
      // ignore JSON parse errors
    }
    throw new Error(errorMessage);
  }

  return response.json() as Promise<T>;
}

// ── Posts ──────────────────────────────────────────────────────────────────

export interface GetPostsParams {
  page?: number;
  limit?: number;
  category?: string;
  tag?: string;
  search?: string;
  status?: string;
  author_id?: number;
}

export async function getPosts(
  params: GetPostsParams = {}
): Promise<{ data: Post[]; meta: Meta }> {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  if (params.category) query.set('category', params.category);
  if (params.tag) query.set('tag', params.tag);
  if (params.search) query.set('search', params.search);
  if (params.status) query.set('status', params.status);
  if (params.author_id) query.set('author_id', String(params.author_id));

  const qs = query.toString();
  return apiFetch<{ data: Post[]; meta: Meta }>(
    `/posts${qs ? `?${qs}` : ''}`
  );
}

export async function getPost(slug: string): Promise<Post> {
  const res = await apiFetch<{ data: Post }>(`/posts/${slug}`);
  return res.data;
}

export async function createPost(
  data: CreatePostData,
  token: string
): Promise<Post> {
  const res = await apiFetch<{ data: Post }>(
    '/posts',
    {
      method: 'POST',
      body: JSON.stringify(data),
    },
    token
  );
  return res.data;
}

export async function updatePost(
  id: number,
  data: Partial<CreatePostData>,
  token: string
): Promise<Post> {
  const res = await apiFetch<{ data: Post }>(
    `/posts/${id}`,
    {
      method: 'PUT',
      body: JSON.stringify(data),
    },
    token
  );
  return res.data;
}

export async function deletePost(id: number, token: string): Promise<void> {
  await apiFetch<unknown>(
    `/posts/${id}`,
    { method: 'DELETE' },
    token
  );
}

// ── Categories ─────────────────────────────────────────────────────────────

export async function getCategories(): Promise<Category[]> {
  const res = await apiFetch<{ data: Category[] }>('/categories');
  return res.data;
}

// ── Comments ───────────────────────────────────────────────────────────────

export async function getComments(
  postId: number,
  page: number = 1
): Promise<{ data: Comment[]; meta: Meta }> {
  return apiFetch<{ data: Comment[]; meta: Meta }>(
    `/comments?post_id=${postId}&page=${page}&limit=50`
  );
}

export async function createComment(
  data: CreateCommentData,
  token?: string
): Promise<Comment> {
  const res = await apiFetch<{ data: Comment }>(
    '/comments',
    {
      method: 'POST',
      body: JSON.stringify(data),
    },
    token
  );
  return res.data;
}

// ── Search ─────────────────────────────────────────────────────────────────

export async function search(
  query: string,
  page: number = 1
): Promise<{ data: SearchResult[]; meta: Meta }> {
  const qs = new URLSearchParams({ q: query, page: String(page) });
  return apiFetch<{ data: SearchResult[]; meta: Meta }>(
    `/search?${qs.toString()}`
  );
}

// ── Auth ───────────────────────────────────────────────────────────────────

export async function login(
  email: string,
  password: string
): Promise<{ token: string; user: User }> {
  const res = await apiFetch<{ data: { token: string; user: User } }>(
    '/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }
  );
  return res.data;
}

export async function register(
  data: RegisterData
): Promise<{ token: string; user: User }> {
  const res = await apiFetch<{ data: { token: string; user: User } }>(
    '/auth/register',
    {
      method: 'POST',
      body: JSON.stringify(data),
    }
  );
  return res.data;
}

export async function getMe(token: string): Promise<User> {
  const res = await apiFetch<{ data: User }>(
    '/auth/me',
    {},
    token
  );
  return res.data;
}
