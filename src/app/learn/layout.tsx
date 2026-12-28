'use client';
import { tr } from '@/i18n/client';
import { useEffect } from 'react';
import { PracticeProjectProvider } from '@/context/ProjectContext';
export default function LearnLayout({children}:{children:React.ReactNode}) {
 // Navigation outside this isolated document must reload before real account APIs can run.
 useEffect(()=>{const onClick=(event:MouseEvent)=>{const a=(event.target instanceof Element?event.target.closest('a'):null);if(!a||a.target==='_blank'||a.hasAttribute('download'))return;const url=new URL(a.href,window.location.href);if(url.origin!==window.location.origin||url.pathname.startsWith('/learn'))return;event.preventDefault();event.stopPropagation();if(url.pathname==='/workspace/arc-cloud'&&a.hasAttribute('data-learning-exit')){window.location.href=url.href;return}alert(tr('This is your practice project. Use Exit practice to return to your real Studio workspace.'));};document.addEventListener('click',onClick,true);return()=>document.removeEventListener('click',onClick,true)},[]);
 return <PracticeProjectProvider>{children}</PracticeProjectProvider>
}
