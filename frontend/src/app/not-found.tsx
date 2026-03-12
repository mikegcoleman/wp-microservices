import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '404 — Page Not Found',
};

export default function NotFound() {
  return (
    <div className="container">
      <div
        style={{
          textAlign: 'center',
          padding: '4rem 1rem',
        }}
      >
        <h1
          style={{
            fontSize: '6rem',
            fontWeight: 800,
            color: 'var(--color-border)',
            lineHeight: 1,
            marginBottom: '0.5rem',
          }}
        >
          404
        </h1>
        <h2 style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>
          Page Not Found
        </h2>
        <p style={{ color: 'var(--color-text-secondary)', marginBottom: '2rem' }}>
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>
        <Link href="/" className="btn btn-primary">
          &larr; Back to Home
        </Link>
      </div>
    </div>
  );
}
