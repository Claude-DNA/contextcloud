/** An explicitly retained, non-canonical version of a cloud card.
 * Attachments, stable card identity and other cards are not duplicated.
 * Keep snapshots outside the current-context table so normal retrieval and publication never
 * accidentally present an abandoned version as evidence. */
import { getClient } from '@/lib/db';
import type { PoolClient } from 'pg';

export type CardAlternative = {
  id: string;
  label: string;
  title: string;
  content: string;
  tags: string[];
  metadata: Record<string, unknown>;
  saved_at: string;
  original_updated_at: string | null;
  is_current?: boolean;
};
export type CardBaseline = Pick<CardAlternative,'title'|'content'|'tags'|'metadata'|'saved_at'> & {
  origin: 'initial'|'recovered'|'existing'; is_current: boolean;
};
export type AlternativeChoice = { retain_previous?: boolean; alternative_label?: string };
export function alternativeLabel(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 200) : '';
}
export const ALT_FIELDS = 'id, label, title, content, tags, metadata, saved_at, original_updated_at';
type Card = Pick<CardAlternative, 'id' | 'title' | 'content' | 'tags' | 'metadata'> & { updated_at: string | null };

async function lockCard(client: PoolClient, id: string, owner: string, type?: string) {
  return (await client.query<Card>(
    `SELECT id, title, content, tags, metadata, updated_at FROM cloud_items WHERE id=$1 AND user_id=$2${type ? ' AND cloud_type=$3' : ''} FOR UPDATE`,
    type ? [id, owner, type] : [id, owner],
  )).rows[0];
}
async function retain(client: PoolClient, card: Card, label: string) {
  await client.query(
    `INSERT INTO cloud_item_alternatives (cloud_item_id,label,title,content,tags,metadata,original_updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [card.id,label || card.title,card.title,card.content,card.tags,JSON.stringify(card.metadata),card.updated_at],
  );
}

/** The previous saved card and the new canonical card commit (or roll back) together.
 * Locking prevents a concurrent edit between capturing the old data and replacing it. */
export async function updateRetainingPrevious(
  id: string, owner: string, label: string,
  update: (client: PoolClient) => Promise<unknown[]>, type?: string,
) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const before = await lockCard(client,id,owner,type);
    if (!before) { await client.query('ROLLBACK'); return []; }
    const rows = await update(client);
    if (!rows.length) { await client.query('ROLLBACK'); return []; }
    const changed = (await client.query(
      'SELECT (title,content,tags,metadata) IS DISTINCT FROM ($2::text,$3::text,$4::text[],$5::jsonb) AS changed FROM cloud_items WHERE id=$1',
      [id,before.title,before.content,before.tags,JSON.stringify(before.metadata)],
    )).rows[0]?.changed;
    if (changed) await retain(client,before,label);
    await client.query('COMMIT');
    return rows;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally { client.release(); }
}

/** Switch the canonical card to the selected alternative, retaining the replaced one.
 * Named alternatives are pinned copies; activating one never consumes it. */
export async function activateAlternative(id: string, owner: string, alternativeId: string | null) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const before = await lockCard(client,id,owner);
    if (!before) { await client.query('ROLLBACK'); return null; }
    const alt = alternativeId === null
      ? (await client.query<CardBaseline>('SELECT title,content,tags,metadata,saved_at,origin FROM cloud_item_baselines WHERE cloud_item_id=$1',[id])).rows[0]
      : (await client.query<CardAlternative>(
        `SELECT ${ALT_FIELDS} FROM cloud_item_alternatives WHERE id=$1 AND cloud_item_id=$2`,
        [alternativeId,id],
      )).rows[0];
    if (!alt) { await client.query('ROLLBACK'); return null; }
    const existing = await client.query(
      `SELECT id FROM cloud_item_alternatives WHERE cloud_item_id=$1
       AND (title,content,tags,metadata) IS NOT DISTINCT FROM ($2::text,$3::text,$4::text[],$5::jsonb)
       UNION ALL SELECT cloud_item_id FROM cloud_item_baselines WHERE cloud_item_id=$1
       AND (title,content,tags,metadata) IS NOT DISTINCT FROM ($2::text,$3::text,$4::text[],$5::jsonb) LIMIT 1`,
      [before.id,before.title,before.content,before.tags,JSON.stringify(before.metadata)],
    );
    if (!existing.rows.length) await retain(client,before,'');
    const result = await client.query(
      `UPDATE cloud_items SET title=$1,content=$2,tags=$3,metadata=$4,updated_at=NOW()
       WHERE id=$5 AND user_id=$6 RETURNING *`,
      [alt.title,alt.content,alt.tags,JSON.stringify(alt.metadata),id,owner],
    );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally { client.release(); }
}

/** Pop the latest saved edit, restoring the prior state without producing an undo entry.
 * Named alternatives, identity, project ownership, scene links and ordering remain unchanged. */
export async function undoCardEdit(id: string, owner: string) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    if (!await lockCard(client,id,owner)) { await client.query('ROLLBACK'); return { kind: 'missing' as const }; }
    const snapshot = (await client.query(
      'SELECT * FROM cloud_item_history WHERE cloud_item_id=$1 ORDER BY seq DESC LIMIT 1',[id],
    )).rows[0];
    if (!snapshot) { await client.query('ROLLBACK'); return { kind: 'empty' as const }; }
    await client.query("SET LOCAL studio.skip_card_history = 'on'");
    const result = await client.query(
      `UPDATE cloud_items SET title=$1,content=$2,tags=$3,metadata=$4,
       final_state_manual=$5,final_state_generated=$6,updated_at=NOW()
       WHERE id=$7 AND user_id=$8 RETURNING *`,
      [snapshot.title,snapshot.content,snapshot.tags,JSON.stringify(snapshot.metadata),snapshot.final_state_manual,snapshot.final_state_generated,id,owner],
    );
    await client.query('DELETE FROM cloud_item_history WHERE seq=$1 AND cloud_item_id=$2',[snapshot.seq,id]);
    await client.query('COMMIT');
    return { kind:'ok' as const, item:result.rows[0] };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally { client.release(); }
}
