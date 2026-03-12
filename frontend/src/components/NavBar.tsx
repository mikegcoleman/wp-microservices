'use client';

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';

export default function NavBar() {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const router = useRouter();

  function handleLogout() {
    logout();
    router.push('/');
    router.refresh();
  }

  return (
    <nav className="site-nav">
      <div className="container">
        <Link href="/" className="nav-logo">
          WP Microservices
        </Link>
        <ul className="nav-links">
          <li>
            <Link href="/">Home</Link>
          </li>
          <li>
            <Link href="/search">Search</Link>
          </li>
          {!isLoading && isAuthenticated && user ? (
            <>
              <li>
                <Link href="/admin" className="nav-cta">
                  + New Post
                </Link>
              </li>
              <li>
                <span className="nav-username">{user.display_name || user.username}</span>
              </li>
              <li>
                <button onClick={handleLogout}>Logout</button>
              </li>
            </>
          ) : !isLoading ? (
            <li>
              <Link href="/login">Login</Link>
            </li>
          ) : null}
        </ul>
      </div>
    </nav>
  );
}
