'use client';

import { tr } from '@/i18n/client';
import { Suspense } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import Sidebar from '@/components/Sidebar';
import Header from '@/components/Header';
import VisualCanvas from '@/components/VisualCanvas';
import { useProject } from '@/context/ProjectContext';

export default function VisualWorkspacePage() {
  const {practice}=useProject();
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className={practice?"flex-1 ml-60 flex flex-col min-w-0 h-dvh overflow-hidden":"flex-1 ml-60 flex flex-col min-w-0"}>
        <Header />
        <Suspense fallback={<div className="flex-1 flex items-center justify-center text-gray-500">{tr("Loading graph editor...")}</div>}>
          <ReactFlowProvider>
            <VisualCanvas />
          </ReactFlowProvider>
        </Suspense>
      </main>
    </div>
  );
}
