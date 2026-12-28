'use client';

import { useSession } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import Header from '@/components/Header';
import Sidebar from '@/components/Sidebar';
import { tr } from '@/i18n/client';

/** Cloud items/drafts are stored per account; guests cannot save them. Keep the navigation
 * and local-only experimentation available, but don't render a misleading empty editor. */
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  const pathname = usePathname();
  const localTool = ['/workspace/audition', '/workspace/character-generator'].includes(pathname);
  if (status === 'authenticated' || localTool) return children;
  const callback = encodeURIComponent(pathname + (typeof window !== 'undefined' ? window.location.search : ''));
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 ml-60 min-w-0">
        <Header />
        {status === 'loading' ? (
          <div className="p-8 text-center text-muted" role="status">{tr('Loading…')}</div>
        ) : (
          <section className="flex flex-col items-center justify-center min-h-[calc(100vh-3.5rem)] p-6">
            <div className="text-center max-w-md">
              <h1 className="text-2xl font-semibold mb-3">{tr('Welcome to ContextCloud Studio')}</h1>
              <p className="text-muted mb-2">{tr('Build structured context clouds and flows, then publish to ContextTube.')}</p>
              <p className="text-sm text-muted mb-6">{tr('Sign in to get started')}</p>
              <div className="flex flex-wrap justify-center gap-3">
                <Link href={`/auth/signup?callbackUrl=${callback}`} className="px-6 py-2.5 bg-accent text-white rounded-lg font-medium">{tr('Create your account')}</Link>
                <Link href={`/auth/signin?callbackUrl=${callback}`} className="px-6 py-2.5 border border-border rounded-lg font-medium">{tr('Sign in')}</Link>
              </div>
              <div className="mt-5 flex flex-wrap justify-center gap-4 text-sm">
                <a href="/learn" className="text-accent font-semibold hover:underline">{tr("Learn by doing · no account needed")}</a>
                <Link href="/docs" className="text-accent hover:underline">{tr('Docs')}</Link>
                <a href="https://contextube.ai" className="text-accent hover:underline">ConteXtube</a>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
