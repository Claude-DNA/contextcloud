import { walletSchema } from './wallet/schema';
import { swarmSchema } from './swarm-schema';
import { query, isDbAvailable } from '@/lib/db';

/** Bump when runMigrations() gains new statements, so every instance applies them once. */
const SCHEMA_VERSION = 15;

/**
 * Runs the migrations once per schema version. Called at server start (src/instrumentation.ts),
 * so a fresh database is ready before the first sign-up.
 */
let ready: Promise<void> | null = null;

export function ensureSchema(): Promise<void> {
  // One check per server instance; a failed check is retried on the next call.
  ready ??= checkSchema().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

async function checkSchema(): Promise<void> {
  try {
    await query(`CREATE TABLE IF NOT EXISTS schema_meta (id INT PRIMARY KEY DEFAULT 1, version INT NOT NULL)`);
    const current = await query('SELECT version FROM schema_meta WHERE id = 1');
    if ((current.rows[0]?.version ?? 0) >= SCHEMA_VERSION) return;
    if (await runMigrations()) {
      await query(
        `INSERT INTO schema_meta (id, version) VALUES (1, $1)
         ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version`,
        [SCHEMA_VERSION]
      );
    } else {
      throw new Error('migrations did not complete');
    }
  } catch (e) {
    console.error('[schema] ensureSchema failed:', e);
    throw e;
  }
}

export async function runMigrations(): Promise<boolean> {
  if (!(await isDbAvailable())) {
    console.error('Database not available — skipping migrations');
    return false;
  }

  try {
    // Accounts. Context Cloud used to share this table with the old ContextTube; it now owns it.
    await query(`
      CREATE TABLE IF NOT EXISTS users (
        id             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        email          TEXT NOT NULL UNIQUE,
        name           TEXT,
        image          TEXT,
        password_hash  TEXT NOT NULL,
        role           TEXT NOT NULL DEFAULT 'user',
        email_verified BOOLEAN NOT NULL DEFAULT FALSE,
        google_ai_key  TEXT,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS cloud_drafts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        type TEXT NOT NULL DEFAULT 'cloud' CHECK (type IN ('cloud', 'flow')),
        layers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        canvas_json JSONB,
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
        tube_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await query(`CREATE INDEX IF NOT EXISTS idx_cloud_drafts_user_id ON cloud_drafts (user_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_cloud_drafts_status ON cloud_drafts (status)`);

    // Ideas
    await query(`
      CREATE TABLE IF NOT EXISTS ideas (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id UUID NOT NULL,
        text TEXT NOT NULL,
        image_url TEXT,
        weight NUMERIC(5,2) NOT NULL DEFAULT 1.0,
        locked BOOLEAN NOT NULL DEFAULT false,
        final_state_manual TEXT,
        final_state_generated TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // Idea transformations
    await query(`
      CREATE TABLE IF NOT EXISTS idea_transformations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        idea_id UUID NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
        source_node_id TEXT,
        source_node_level TEXT,
        text TEXT NOT NULL,
        weight NUMERIC(5,2) NOT NULL DEFAULT 1.0,
        locked BOOLEAN NOT NULL DEFAULT false,
        transform_type TEXT NOT NULL DEFAULT 'additive',
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // Arcs
    await query(`
      CREATE TABLE IF NOT EXISTS arcs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // Chapters
    await query(`
      CREATE TABLE IF NOT EXISTS chapters (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        arc_id UUID NOT NULL REFERENCES arcs(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // Plots
    await query(`
      CREATE TABLE IF NOT EXISTS plots (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        chapter_id UUID NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        content TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        active_alternative_id UUID,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // Plot alternatives
    await query(`
      CREATE TABLE IF NOT EXISTS plot_alternatives (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        plot_id UUID NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        content TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // Plot dimension weights
    await query(`
      CREATE TABLE IF NOT EXISTS plot_dimension_weights (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        plot_id UUID NOT NULL REFERENCES plots(id) ON DELETE CASCADE UNIQUE,
        characters_pct NUMERIC(5,2) NOT NULL DEFAULT 25.0,
        ideas_pct NUMERIC(5,2) NOT NULL DEFAULT 25.0,
        scene_pct NUMERIC(5,2) NOT NULL DEFAULT 25.0,
        arc_pct NUMERIC(5,2) NOT NULL DEFAULT 25.0,
        predictability NUMERIC(5,2) NOT NULL DEFAULT 50.0,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // Plot element weights
    await query(`
      CREATE TABLE IF NOT EXISTS plot_element_weights (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        plot_id UUID NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
        dimension TEXT NOT NULL,
        element_id UUID NOT NULL,
        element_type TEXT NOT NULL,
        weight NUMERIC(5,2) NOT NULL DEFAULT 1.0,
        locked BOOLEAN NOT NULL DEFAULT false
      )
    `);

    // Weight overrides
    await query(`
      CREATE TABLE IF NOT EXISTS weight_overrides (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        node_id UUID NOT NULL,
        node_type TEXT NOT NULL,
        idea_id UUID NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
        weight NUMERIC(5,2) NOT NULL,
        locked BOOLEAN NOT NULL DEFAULT false,
        UNIQUE(node_id, node_type, idea_id)
      )
    `);

    // Narrative vectors (Phase 2 — 8-axis element analysis)
    await query(`
      CREATE TABLE IF NOT EXISTS narrative_vectors (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        element_id UUID NOT NULL,
        element_type TEXT NOT NULL,  -- 'idea' | 'character'
        element_text TEXT NOT NULL,  -- snapshot of text when vectorized
        emotional_intensity NUMERIC(4,3) NOT NULL DEFAULT 0,
        philosophical_depth NUMERIC(4,3) NOT NULL DEFAULT 0,
        physical_presence   NUMERIC(4,3) NOT NULL DEFAULT 0,
        plot_momentum       NUMERIC(4,3) NOT NULL DEFAULT 0,
        tension             NUMERIC(4,3) NOT NULL DEFAULT 0,
        mystery             NUMERIC(4,3) NOT NULL DEFAULT 0,
        intimacy            NUMERIC(4,3) NOT NULL DEFAULT 0,
        resolution_tendency NUMERIC(4,3) NOT NULL DEFAULT 0,
        computed_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(element_id, element_type)
      )
    `);

    // Cloud items — shared table for Characters, References, Scenes, World clouds
    await query(`
      CREATE TABLE IF NOT EXISTS cloud_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id TEXT NOT NULL,
        cloud_type TEXT NOT NULL CHECK (cloud_type IN ('characters', 'references', 'scenes', 'world')),
        title TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        tags TEXT[] NOT NULL DEFAULT '{}',
        metadata JSONB NOT NULL DEFAULT '{}',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await query(`CREATE INDEX IF NOT EXISTS idx_cloud_items_user_type ON cloud_items (user_id, cloud_type)`);

    // Expand cloud_type CHECK to include ideas + arc (chat-based creation)
    await query(`ALTER TABLE cloud_items DROP CONSTRAINT IF EXISTS cloud_items_cloud_type_check`);
    await query(`ALTER TABLE cloud_items ADD CONSTRAINT cloud_items_cloud_type_check CHECK (cloud_type IN ('characters', 'references', 'scenes', 'world', 'ideas', 'arc'))`);

    // Cloud item final states (columns added to cloud_items)
    await query(`ALTER TABLE cloud_items ADD COLUMN IF NOT EXISTS final_state_manual TEXT`);
    await query(`ALTER TABLE cloud_items ADD COLUMN IF NOT EXISTS final_state_generated TEXT`);

    // Cloud item transformations
    await query(`
      CREATE TABLE IF NOT EXISTS cloud_item_transformations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        cloud_item_id UUID NOT NULL REFERENCES cloud_items(id) ON DELETE CASCADE,
        source_node_id TEXT,
        source_node_level TEXT,
        text TEXT NOT NULL,
        weight NUMERIC(5,2) NOT NULL DEFAULT 1.0,
        locked BOOLEAN NOT NULL DEFAULT false,
        transform_type TEXT NOT NULL DEFAULT 'additive',
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await query(`CREATE INDEX IF NOT EXISTS idx_cloud_item_trans_item_id ON cloud_item_transformations (cloud_item_id)`);

    // Provenance columns on transformations (Phase 0 — Engram Protocol alignment)
    await query(`ALTER TABLE cloud_item_transformations ADD COLUMN IF NOT EXISTS source_type TEXT`);
    await query(`ALTER TABLE cloud_item_transformations ADD COLUMN IF NOT EXISTS pipeline_steps TEXT[] DEFAULT '{}'`);
    await query(`ALTER TABLE cloud_item_transformations ADD COLUMN IF NOT EXISTS source_text_hash TEXT`);

    // Arc scaffold — junction table linking cloud_items to arc scenes
    await query(`
      CREATE TABLE IF NOT EXISTS cloud_item_scenes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        cloud_item_id UUID NOT NULL REFERENCES cloud_items(id) ON DELETE CASCADE,
        arc_item_id UUID NOT NULL REFERENCES cloud_items(id) ON DELETE CASCADE,
        UNIQUE(cloud_item_id, arc_item_id),
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await query(`CREATE INDEX IF NOT EXISTS idx_cloud_item_scenes_item ON cloud_item_scenes(cloud_item_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_cloud_item_scenes_arc ON cloud_item_scenes(arc_item_id)`);

    // Projects — first-class container for cloud items
    await query(`
      CREATE TABLE IF NOT EXISTS projects (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await query(`CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id)`);
    await query(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS cloud_file_meta JSONB NOT NULL DEFAULT '{}'::jsonb`);

    // Add project_id to cloud_items
    await query(`ALTER TABLE cloud_items ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES projects(id) ON DELETE SET NULL`);
    await query(`CREATE INDEX IF NOT EXISTS idx_cloud_items_project ON cloud_items(project_id)`);

    // Engram Protocol — Phase 1 columns on cloud_items
    await query(`ALTER TABLE cloud_items ADD COLUMN IF NOT EXISTS confidence NUMERIC(4,3) DEFAULT 1.0`);
    await query(`ALTER TABLE cloud_items ADD COLUMN IF NOT EXISTS source_type TEXT`);
    await query(`ALTER TABLE cloud_items ADD COLUMN IF NOT EXISTS source_ref TEXT`);
    await query(`ALTER TABLE cloud_items ADD COLUMN IF NOT EXISTS formed_at TIMESTAMPTZ`);
    await query(`ALTER TABLE cloud_items ADD COLUMN IF NOT EXISTS engram_type TEXT`);
    // engram_type CHECK deferred — will add once enum is finalized in protocol spec

    // BYOT — user-stored Google AI key
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS google_ai_key TEXT`);

    // The visual editor saves drafts as type 'graph' (v2).
    await query(`ALTER TABLE cloud_drafts DROP CONSTRAINT IF EXISTS cloud_drafts_type_check`);
    await query(`ALTER TABLE cloud_drafts ADD CONSTRAINT cloud_drafts_type_check CHECK (type IN ('cloud', 'flow', 'graph'))`);

    // Sessions are tied to an epoch; bumping it signs the account out everywhere (v2).
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_epoch INTEGER NOT NULL DEFAULT 0`);
    await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email))`);

    // Flow settings on drafts: source work, rights, purchase link, project (v3).
    await query(`ALTER TABLE cloud_drafts ADD COLUMN IF NOT EXISTS meta_json JSONB NOT NULL DEFAULT '{}'::jsonb`);

    // The text a project was built from, kept for quote checks and as L5 source text (v3).
    await query(`
      CREATE TABLE IF NOT EXISTS project_sources (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id     TEXT NOT NULL,
        project_id  UUID REFERENCES projects(id) ON DELETE CASCADE,
        filename    TEXT NOT NULL DEFAULT '',
        text        TEXT NOT NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await query(`CREATE INDEX IF NOT EXISTS idx_project_sources_project ON project_sources (user_id, project_id)`);

    // v4: ideas live in cloud_items like every other cloud. Copy any rows from the old ideas
    // table (whose project_id column held the user id) with the same ids, so narrative vectors,
    // weights and transformations keep pointing at them. The old tables stay as an archive.
    await query(`
      INSERT INTO cloud_items (id, user_id, cloud_type, title, content, metadata, sort_order,
                               final_state_manual, final_state_generated, created_at, updated_at)
      SELECT i.id, i.project_id::text, 'ideas', left(split_part(i.text, E'\n', 1), 80), i.text,
             jsonb_build_object('weight', i.weight, 'locked', i.locked, 'image_url', i.image_url, 'migrated_from', 'ideas'),
             i.sort_order, i.final_state_manual, i.final_state_generated, i.created_at, i.updated_at
      FROM ideas i
      WHERE NOT EXISTS (SELECT 1 FROM cloud_items c WHERE c.id = i.id)
    `);
    await query(`
      INSERT INTO cloud_item_transformations (id, cloud_item_id, source_node_id, source_node_level, text, weight, locked, transform_type, created_at)
      SELECT t.id, t.idea_id, t.source_node_id, t.source_node_level, t.text, t.weight, t.locked, t.transform_type, t.created_at
      FROM idea_transformations t
      WHERE EXISTS (SELECT 1 FROM cloud_items c WHERE c.id = t.idea_id)
        AND NOT EXISTS (SELECT 1 FROM cloud_item_transformations x WHERE x.id = t.id)
    `);

    // v5: each user picks an AI provider and model and brings their own key. Keys are sealed
    // per provider in ai_keys ({ google: "enc:v1:…", anthropic: …}); an existing Google key moves there.
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_provider TEXT`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_model TEXT`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_model_light TEXT`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_keys JSONB NOT NULL DEFAULT '{}'::jsonb`);
    // v8: the writer's saved state formulas (was browser-only storage).
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS state_library JSONB NOT NULL DEFAULT '[]'::jsonb`);
    await query(`
      UPDATE users SET ai_keys = ai_keys || jsonb_build_object('google', google_ai_key)
      WHERE google_ai_key IS NOT NULL AND google_ai_key <> '' AND NOT (ai_keys ? 'google')
    `);

    // v6: a project can be published as a ConteXtube cloud; remember where, so publishing again updates it.
    await query(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS cloud_slug TEXT`);
    await query(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS cloud_published_at TIMESTAMPTZ`);

    // v7: illustrations. Files live in images (served at /api/v1/images/<id>); an item's picture is
    // metadata.image. Users pick an image provider and model; projects keep one illustration style.
    await query(`
      CREATE TABLE IF NOT EXISTS images (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id     UUID NOT NULL,
        project_id  UUID,
        item_id     UUID,
        kind        TEXT NOT NULL CHECK (kind IN ('generated', 'public_domain', 'upload')),
        mime        TEXT NOT NULL,
        bytes       BYTEA NOT NULL,
        width       INTEGER,
        height      INTEGER,
        prompt      TEXT,
        model       TEXT,
        source_url  TEXT,
        credit      TEXT,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await query(`CREATE INDEX IF NOT EXISTS images_item_idx ON images (item_id)`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS image_provider TEXT`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS image_model TEXT`);
    await query(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS illustration_style TEXT`);

    // API keys — programmatic access for AI agents and integrations
    await query(`
      CREATE TABLE IF NOT EXISTS user_api_keys (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id      TEXT NOT NULL,
        key_hash     TEXT NOT NULL UNIQUE,
        key_prefix   TEXT NOT NULL,
        label        TEXT NOT NULL DEFAULT 'Unnamed key',
        is_active    BOOLEAN NOT NULL DEFAULT TRUE,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_used_at TIMESTAMPTZ
      )
    `);
    await query(`CREATE INDEX IF NOT EXISTS idx_api_keys_user   ON user_api_keys (user_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_api_keys_hash   ON user_api_keys (key_hash)`);

    // v9: character states writers make from stories. A row is in the writer's own library, offered to the
    // shared Studio library (review: pending → approved or rejected), or both.
    await query(`
      CREATE TABLE IF NOT EXISTS character_states (
        id            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        work          TEXT NOT NULL,
        character     TEXT NOT NULL,
        state         JSONB NOT NULL,
        in_library    BOOLEAN NOT NULL DEFAULT TRUE,
        review        TEXT NOT NULL DEFAULT 'none',
        created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        reviewed_at   TIMESTAMPTZ
      )
    `);
    await query(`CREATE INDEX IF NOT EXISTS idx_character_states_user   ON character_states (user_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_character_states_review ON character_states (review)`);

    // v13: explicit, private alternatives for any of the six context cloud card types.
    await query(`
      CREATE TABLE IF NOT EXISTS cloud_item_alternatives (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        cloud_item_id UUID NOT NULL REFERENCES cloud_items(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        tags TEXT[] NOT NULL DEFAULT '{}',
        metadata JSONB NOT NULL DEFAULT '{}',
        original_updated_at TIMESTAMPTZ,
        saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await query(`CREATE INDEX IF NOT EXISTS idx_cloud_item_alternatives_item ON cloud_item_alternatives (cloud_item_id, saved_at)`);

    // Keep ten prior saved states per card. Capture all card-field mutations, including
    // illustration/formula edits, at the database boundary (same transaction as the edit).
    // Undo consumes the newest entry; the transaction-local flag prevents recording undo itself.
    await query(`
      CREATE TABLE IF NOT EXISTS cloud_item_history (
        seq BIGSERIAL PRIMARY KEY,
        cloud_item_id UUID NOT NULL REFERENCES cloud_items(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        tags TEXT[] NOT NULL,
        metadata JSONB NOT NULL,
        final_state_manual TEXT,
        final_state_generated TEXT,
        saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await query(`CREATE INDEX IF NOT EXISTS idx_cloud_item_history_card ON cloud_item_history (cloud_item_id, seq DESC)`);
    await query(`
      CREATE OR REPLACE FUNCTION studio_capture_card_history() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF current_setting('studio.skip_card_history', true) = 'on' THEN RETURN NEW; END IF;
        IF ROW(OLD.title,OLD.content,OLD.tags,OLD.metadata,OLD.final_state_manual,OLD.final_state_generated)
           IS NOT DISTINCT FROM ROW(NEW.title,NEW.content,NEW.tags,NEW.metadata,NEW.final_state_manual,NEW.final_state_generated)
        THEN RETURN NEW; END IF;
        INSERT INTO cloud_item_history
          (cloud_item_id,title,content,tags,metadata,final_state_manual,final_state_generated)
        VALUES (OLD.id,OLD.title,OLD.content,OLD.tags,OLD.metadata,OLD.final_state_manual,OLD.final_state_generated);
        DELETE FROM cloud_item_history WHERE cloud_item_id=OLD.id AND seq IN
          (SELECT seq FROM cloud_item_history WHERE cloud_item_id=OLD.id ORDER BY seq DESC OFFSET 10);
        RETURN NEW;
      END;
      $$
    `);
    await query(`
      CREATE OR REPLACE TRIGGER studio_card_history
      BEFORE UPDATE OF title,content,tags,metadata,final_state_manual,final_state_generated ON cloud_items
      FOR EACH ROW EXECUTE FUNCTION studio_capture_card_history()
    `);

    // v14: immutable baseline of each card. New cards capture their creation state.
    // Existing cards use the earliest surviving named alternative or undo snapshot, or
    // their current saved state if no earlier version is available. Never invent lost history.
    await query(`
      CREATE TABLE IF NOT EXISTS cloud_item_baselines (
        cloud_item_id UUID PRIMARY KEY REFERENCES cloud_items(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        tags TEXT[] NOT NULL,
        metadata JSONB NOT NULL,
        saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        origin TEXT NOT NULL CHECK (origin IN ('initial','recovered','existing'))
      )
    `);
    await query(`
      CREATE OR REPLACE FUNCTION studio_capture_card_baseline() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO cloud_item_baselines (cloud_item_id,title,content,tags,metadata,saved_at,origin)
        VALUES (NEW.id,NEW.title,NEW.content,NEW.tags,NEW.metadata,COALESCE(NEW.created_at,NOW()),'initial')
        ON CONFLICT (cloud_item_id) DO NOTHING;
        RETURN NEW;
      END;
      $$
    `);
    await query(`
      CREATE OR REPLACE TRIGGER studio_card_baseline AFTER INSERT ON cloud_items
      FOR EACH ROW EXECUTE FUNCTION studio_capture_card_baseline()
    `);
    await query(`
      INSERT INTO cloud_item_baselines (cloud_item_id,title,content,tags,metadata,saved_at,origin)
      SELECT c.id, COALESCE(v.title,c.title), COALESCE(v.content,c.content),
        COALESCE(v.tags,c.tags), COALESCE(v.metadata,c.metadata),
        COALESCE(v.saved_at,c.updated_at,c.created_at,NOW()),
        CASE WHEN v.saved_at IS NOT NULL THEN 'recovered' ELSE 'existing' END
      FROM cloud_items c
      LEFT JOIN LATERAL (
        SELECT title,content,tags,metadata,saved_at FROM (
          SELECT a.title,a.content,a.tags,a.metadata,COALESCE(a.original_updated_at,a.saved_at) AS saved_at
          FROM cloud_item_alternatives a WHERE a.cloud_item_id=c.id
          UNION ALL
          SELECT h.title,h.content,h.tags,h.metadata,h.saved_at
          FROM cloud_item_history h WHERE h.cloud_item_id=c.id
        ) versions ORDER BY saved_at ASC LIMIT 1
      ) v ON true
      WHERE NOT EXISTS (SELECT 1 FROM cloud_item_baselines b WHERE b.cloud_item_id=c.id)
      ON CONFLICT (cloud_item_id) DO NOTHING
    `);

    // v10: Character State Engine settings per project (seed, moral weights, story temperature, flag budget).
    await query(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS engine JSONB NOT NULL DEFAULT '{}'::jsonb`);

    await query(walletSchema);
    // v15: opt-in project-scoped swarm grants, immutable snapshots and proposals.
    await query(swarmSchema);
    console.log('Migrations complete');
    return true;
  } catch (e) {
    console.error('Migration error:', e);
    return false;
  }
}
