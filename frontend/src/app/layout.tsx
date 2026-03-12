import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import NavBar from '@/components/NavBar';

export const metadata: Metadata = {
  title: {
    default: 'WP Microservices',
    template: '%s | WP Microservices',
  },
  description: 'A WordPress-like blogging platform built with microservices.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <div className="site-wrapper">
            <NavBar />
            <main className="site-main">
              {children}
            </main>
            <footer className="site-footer">
              <div className="container">
                <p>
                  &copy; {new Date().getFullYear()} WP Microservices &mdash; Built with Next.js 14
                </p>
              </div>
            </footer>
          </div>
        </AuthProvider>
      </body>
    </html>
  );
}
