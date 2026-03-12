export interface Tag {
  id: number;
  name: string;
  slug: string;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  description?: string;
  post_count?: number;
}

export interface User {
  id: number;
  username: string;
  email: string;
  role: 'admin' | 'editor' | 'author' | 'subscriber';
  display_name: string;
}

export interface Post {
  id: number;
  title: string;
  slug: string;
  content: string;
  excerpt: string;
  author_id: number;
  author_name: string;
  category_id: number | null;
  status: 'draft' | 'published' | 'private';
  featured_image_url: string | null;
  view_count: number;
  comment_count: number;
  published_at: string | null;
  created_at: string;
  category: Category | null;
  tags: Tag[];
}

export interface Comment {
  id: number;
  post_id: number;
  parent_id: number | null;
  author_id: number | null;
  author_name: string;
  author_email: string;
  content: string;
  status: 'pending' | 'approved' | 'spam';
  created_at: string;
  replies?: Comment[];
}

export interface Meta {
  total: number;
  page: number;
  limit: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: Meta;
}

export interface SingleResponse<T> {
  data: T;
}

export interface AuthResponse {
  data: {
    token: string;
    user: User;
  };
}

export interface SearchResult {
  id: number;
  title: string;
  slug: string;
  excerpt: string;
  author_name: string;
  published_at: string | null;
  created_at: string;
  category: Category | null;
  featured_image_url: string | null;
  comment_count: number;
  view_count: number;
}

export interface RegisterData {
  username: string;
  email: string;
  password: string;
  display_name: string;
}

export interface CreatePostData {
  title: string;
  content: string;
  excerpt: string;
  category_id?: number | null;
  status: 'draft' | 'published';
  tags?: string[];
}

export interface CreateCommentData {
  post_id: number;
  parent_id?: number | null;
  author_name?: string;
  author_email?: string;
  content: string;
}

export interface ApiError {
  error: string;
}
