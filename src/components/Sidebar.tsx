'use client';

import { tr } from '@/i18n/client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useProject } from '@/context/ProjectContext';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const MAIN_ITEMS: NavItem[] = [
  { label: 'Arc Cloud', href: '/workspace/arc-cloud', icon: ArcIcon },
];

const CLOUD_ITEMS: NavItem[] = [
  { label: 'Characters', href: '/workspace/characters-cloud', icon: CharactersIcon },
  { label: 'Stage', href: '/workspace/scenes-cloud', icon: ScenesIcon },
  { label: 'World', href: '/workspace/world-cloud', icon: WorldIcon },
  { label: 'Ideas', href: '/workspace/ideas-cloud', icon: IdeasIcon },
  { label: 'References', href: '/workspace/references-cloud', icon: ReferencesIcon },
];

const CAPTURE_ITEMS: NavItem[] = [
  { label: 'Quick Capture', href: '/workspace/add-to-cloud', icon: QuickCaptureIcon },
  { label: 'Chat Creator', href: '/projects/new/chat', icon: ChatIcon },
];

const TOOL_ITEMS: NavItem[] = [
  { label: 'Visual Editor', href: '/workspace/visual', icon: CanvasIcon },
  { label: 'Audition', href: '/workspace/audition', icon: AuditionIcon },
  { label: 'Character Generator', href: '/workspace/character-generator', icon: GeneratorIcon },
  { label: 'Character Engine', href: '/workspace/engine', icon: EngineIcon },
];

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-3 pt-5 pb-1">
      <span className="text-[10px] uppercase tracking-widest text-white/30 font-medium">
        {children}
      </span>
    </div>
  );
}

export default function Sidebar() {
  const pathname = usePathname();
  const {practice}=useProject();
  const target=(href:string)=>practice?href.replace("/workspace/","/learn/"):href;
  const supported=(h:string)=>!practice||!["/workspace/add-to-cloud","/projects/new/chat","/workspace/engine"].includes(h);
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (href: string) =>
    href === '/'
      ? pathname === '/'
      : pathname.startsWith(target(href).split('?')[0]);

  const linkCls = (href: string, accent = false) =>
    `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
      isActive(href)
        ? 'bg-white/10 text-white'
        : accent
          ? 'text-white/80 hover:text-white hover:bg-white/5'
          : 'text-white/60 hover:text-white hover:bg-white/5'
    }`;

  return (
    <>
      <button type="button" aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileOpen} aria-controls="studio-navigation"
        onClick={() => setMobileOpen(v => !v)}
        className="md:hidden fixed top-2 left-2 z-50 flex h-10 w-10 items-center justify-center rounded-lg bg-sidebar-bg text-white shadow">
        {mobileOpen ? <span aria-hidden className="text-xl">×</span> : <svg aria-hidden viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><path d="M3 6h18M3 12h18M3 18h18" /></svg>}
      </button>
      {mobileOpen && <div className="fixed inset-0 bg-black/40 z-30 md:hidden" aria-hidden="true" onClick={() => setMobileOpen(false)} />}
      <aside id="studio-navigation" className={`studio-sidebar fixed left-0 top-0 h-full w-60 bg-sidebar-bg text-sidebar-fg flex-col z-40 ${mobileOpen ? 'flex' : 'hidden md:flex'}`}
        onClick={event => { if (event.target instanceof Element && event.target.closest('a')) setMobileOpen(false); }}
        onKeyDown={event => { if (event.key === 'Escape') setMobileOpen(false); }}>
      {/* Logo */}
      <div className="px-5 py-5 border-b border-white/10">
        <Link href={target("/workspace/arc-cloud")} className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center text-white font-bold text-sm">{tr("CC")}</div>
          <div>
            <div className="font-semibold text-sm text-white leading-tight">{tr("ContextCloud")}</div>
            <div className="text-[10px] text-white/50 tracking-wide uppercase">{tr("Studio")}</div>
          </div>
        </Link>
      </div>

      <div className="px-3 pt-3">
        <Link
          href={practice?"/learn/traditional":"/new"}
          className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
            isActive('/new') ? 'bg-accent-hover text-white' : 'bg-accent text-white hover:bg-accent-hover'
          }`}
        >
          <span aria-hidden className="text-base leading-none">+</span>{tr("New flow")}</Link>
      </div>

      <nav className="flex-1 px-3 py-2 overflow-y-auto">
        {/* Arc Cloud â€” primary entry point */}
        <div className="pt-2 pb-1">
          {MAIN_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={target(item.href)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                isActive(item.href)
                  ? 'bg-white/10 text-white border-l-2 border-accent'
                  : 'text-white/80 hover:text-white hover:bg-white/5'
              }`}
            >
              <item.icon className="w-[18px] h-[18px] shrink-0" />
              {tr(item.label)}
            </Link>
          ))}
        </div>

        {/* CLOUDS section */}
        <SectionLabel>{tr("Clouds")}</SectionLabel>
        <div className="space-y-0.5">
          {CLOUD_ITEMS.map((item) => (
            <Link key={item.href} href={target(item.href)} className={linkCls(item.href)}>
              <item.icon className="w-4 h-4 shrink-0" />
              {tr(item.label)}
            </Link>
          ))}
        </div>

        {/* CAPTURE section */}
        <SectionLabel>{tr("Capture")}</SectionLabel>
        <div className="space-y-0.5">
          {CAPTURE_ITEMS.filter(item=>supported(item.href)).map((item) => (
            <Link key={item.href} href={target(item.href)} className={linkCls(item.href)}>
              <item.icon className="w-4 h-4 shrink-0" />
              {tr(item.label)}
            </Link>
          ))}
        </div>

        {/* TOOLS section */}
        <SectionLabel>{tr("Tools")}</SectionLabel>
        <div className="space-y-0.5">
          {TOOL_ITEMS.filter(item=>supported(item.href)).map((item) => (
            <Link key={item.href} href={target(item.href)} className={linkCls(item.href)}>
              <item.icon className="w-4 h-4 shrink-0" />
              {tr(item.label)}
            </Link>
          ))}
        </div>
        {!practice&&<Link href="/workspace/swarm" className={linkCls("/workspace/swarm")}><span aria-hidden className="w-4 text-center">⛓</span>{tr("Swarm workspace")}</Link>}
      </nav>

      {/* Footer */}
      {!practice&&<Link href="/wallet" className="mx-4 my-2 text-xs text-amber-300">Context Tokens · Wallet</Link>}
      <div className="px-3 py-3 border-t border-white/10 space-y-0.5">
        {!practice?<a href="/learn" className="block px-3 py-2 rounded-lg text-sm font-semibold text-white bg-white/10">{tr("Learn by doing")}</a>:<a href="/workspace/arc-cloud" data-learning-exit className="block px-3 py-2 rounded-lg text-sm font-semibold text-white bg-white/10">{tr("Exit practice")}</a>}
        {!practice&&<>
        <Link
          href="/drafts"
          className={`flex items-center gap-2 px-3 py-1.5 text-xs rounded-lg transition-colors ${
            pathname === '/drafts'
              ? 'bg-white/10 text-white'
              : 'text-white/40 hover:text-white/70'
          }`}
        >
          <DraftsIcon className="w-3 h-3" />{tr("Drafts")}</Link>
        <Link
          href="/workspace/settings"
          className={`flex items-center gap-2 px-3 py-1.5 text-xs rounded-lg transition-colors ${
            pathname === '/workspace/settings'
              ? 'bg-white/10 text-white'
              : 'text-white/40 hover:text-white/70'
          }`}
        >
          <SettingsIcon className="w-3 h-3" />{tr("Settings")}</Link>
        <a
          href="https://contextube.ai"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 px-3 py-1.5 text-xs text-white/40 hover:text-white/70 transition-colors"
        >
          <ExternalIcon className="w-3 h-3" />{tr("contextube.ai")}</a></>}
      </div>
    </aside>
    </>
  );
}

function ArcIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5" />
    </svg>
  );
}

function CharactersIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
    </svg>
  );
}

function ScenesIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zM18.75 10.5h.008v.008h-.008V10.5z" />
    </svg>
  );
}

function WorldIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418" />
    </svg>
  );
}

function IdeasIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
    </svg>
  );
}

function ReferencesIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
    </svg>
  );
}

function QuickCaptureIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
    </svg>
  );
}

function ChatIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 011.037-.443 48.282 48.282 0 005.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z" />
    </svg>
  );
}

function DraftsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
    </svg>
  );
}

function SettingsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}

function ExternalIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
    </svg>
  );
}

function AuditionIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 5h9v6a4.5 4.5 0 01-9 0V5zm2.5 5.5c.6.7 1.2 1 2 1s1.400-.3 2-1M11 13.500V15a4.500 4.500 0 009 0V9h-7" />
    </svg>
  );
}

function GeneratorIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 12a4 4 0 100-8 4 4 0 000 8zm-7 8a7 7 0 0114 0M19 3v4m-2-2h4" />
    </svg>
  );
}

function EngineIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v18M3 12h18M7 16l3-5 4 2 4-7" />
    </svg>
  );
}

function CanvasIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.53 16.122a3 3 0 00-5.78 1.128 2.25 2.25 0 01-2.4 2.245 4.5 4.5 0 008.4-2.245c0-.399-.078-.78-.22-1.128zm0 0a15.998 15.998 0 003.388-1.62m-5.043-.025a15.994 15.994 0 011.622-3.395m3.42 3.42a15.995 15.995 0 004.764-4.648l3.876-5.814a1.151 1.151 0 00-1.597-1.597L14.146 6.32a15.996 15.996 0 00-4.649 4.763m3.42 3.42a6.776 6.776 0 00-3.42-3.42" />
    </svg>
  );
}
