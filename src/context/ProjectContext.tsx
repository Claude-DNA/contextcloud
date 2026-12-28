'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { useLocale } from '@/i18n/client';
import { practiceProject, PRACTICE_ID, load } from '@/lib/learning/data';
import { inPractice } from '@/lib/learning/client';

interface Project {
  id: string;
  title: string;
  description: string;
  created_at: string;
  item_count: number;
  /** Set once the project has been published as a ConteXtube cloud. */
  cloud_slug?: string | null;
  cloud_published_at?: string | null;
}

interface ProjectContextValue {
  practice?: boolean;
  activeProjectId: string | null;
  /** True once the saved selection has been read. Pages that load per-project data wait for it,
   *  so they don't first load "no project" and race the real request. */
  projectReady: boolean;
  setActiveProjectId: (id: string | null) => void;
  projects: Project[];
  refreshProjects: () => Promise<void>;
}

const ProjectContext = createContext<ProjectContextValue>({
  activeProjectId: null,
  projectReady: false,
  setActiveProjectId: () => {},
  projects: [],
  refreshProjects: async () => {},
});

const LS_KEY = 'cc_active_project_id';

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const { status, data: session } = useSession();
  const owner = session?.user?.id ?? null;
  const refreshSequence = useRef(0);
  const [activeProjectId, setActiveProjectIdState] = useState<string | null>(null);
  const [accountProjects, setAccountProjects] = useState<{ owner: string; items: Project[] } | null>(null);
  const projects = accountProjects && accountProjects.owner === owner ? accountProjects.items : [];
  const [projectReady, setProjectReady] = useState(false);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(LS_KEY);
      if (stored) setActiveProjectIdState(stored);
    } catch { /* ignore */ }
    setProjectReady(true);
  }, []);

  const setActiveProjectId = useCallback((id: string | null) => {
    setActiveProjectIdState(id);
    try {
      if (id) {
        localStorage.setItem(LS_KEY, id);
      } else {
        localStorage.removeItem(LS_KEY);
      }
    } catch { /* ignore */ }
  }, []);

  const refreshProjects = useCallback(async () => {
    if (!owner || inPractice()) return;
    const sequence = ++refreshSequence.current;
    try {
      const res = await fetch('/api/v1/projects');
      if (res.ok) {
        const data = await res.json();
        const fresh: Project[] = data.projects || [];
        if (sequence !== refreshSequence.current) return;
        setAccountProjects({ owner, items: fresh });
        setActiveProjectIdState(current => {
          if (!current || fresh.some(p => p.id === current)) return current;
          try { localStorage.removeItem(LS_KEY); } catch { /* ignore */ }
          return null;
        });
      }
    } catch { /* ignore */ }
  }, [owner]);

  // Fetch on account changes and invalidate a preceding account's requests.
  useEffect(() => {
    if (status === 'authenticated') void refreshProjects();
    return () => { refreshSequence.current++; };
  }, [refreshProjects, status]);

  return (
    <ProjectContext.Provider value={{ activeProjectId, projectReady, setActiveProjectId, projects, refreshProjects }}>
      {children}
    </ProjectContext.Provider>
  );
}

export function useProject() {
  return useContext(ProjectContext);
}

export function PracticeProjectProvider({children}:{children:React.ReactNode}) {
 const locale=useLocale();
 const [project,setProject]=useState(()=>practiceProject(locale));
 useEffect(()=>{const refresh=()=>setProject({...practiceProject(locale),item_count:load().items.length});refresh();window.addEventListener('cc-learning-update',refresh);return()=>window.removeEventListener('cc-learning-update',refresh)},[locale]);
 return <ProjectContext.Provider value={{practice:true,activeProjectId:PRACTICE_ID,projectReady:true,projects:[project],setActiveProjectId:()=>{},refreshProjects:async()=>{setProject({...practiceProject(locale),item_count:load().items.length})}}}>{children}</ProjectContext.Provider>
}
