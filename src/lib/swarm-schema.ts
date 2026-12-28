// Private opt-in swarm workspace. Credentials cannot authenticate on ordinary Studio routes.
export const swarmSchema = `
CREATE TABLE IF NOT EXISTS swarm_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES swarm_grants(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('orchestrator','agent')),
  permissions TEXT[] NOT NULL,
  cloud_types TEXT[] NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  requests_window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  requests_in_window INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((role='orchestrator' AND parent_id IS NULL) OR (role='agent' AND parent_id IS NOT NULL))
);
ALTER TABLE swarm_grants ADD COLUMN IF NOT EXISTS requests_window_start TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE swarm_grants ADD COLUMN IF NOT EXISTS requests_in_window INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS swarm_grants_project_idx ON swarm_grants(project_id);
CREATE TABLE IF NOT EXISTS swarm_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  cards JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS swarm_snapshots_project_idx ON swarm_snapshots(project_id,created_at);
CREATE TABLE IF NOT EXISTS swarm_proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  snapshot_id UUID NOT NULL REFERENCES swarm_snapshots(id) ON DELETE CASCADE,
  grant_id UUID REFERENCES swarm_grants(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  task_ref TEXT NOT NULL DEFAULT '',
  changes JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  resolution TEXT,
  resolved_by UUID REFERENCES swarm_grants(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS swarm_proposals_project_idx ON swarm_proposals(project_id,created_at);
`;
