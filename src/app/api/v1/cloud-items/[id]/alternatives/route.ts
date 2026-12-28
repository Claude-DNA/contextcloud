import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/api-auth';
import { query, isDbAvailable } from '@/lib/db';
import { ensureSchema } from '@/lib/migrations';
import { activateAlternative, undoCardEdit } from '@/lib/context-alternatives';
import { isUuid } from '@/lib/uuid';
type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const owner = await getAuthUserId(req);
  if (!owner) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  if (!(await isDbAvailable())) return NextResponse.json({ error: 'Database not available' }, { status: 503 });
  await ensureSchema();
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const res = await query(
    `SELECT ci.id, ci.title AS current_title,
       (SELECT COALESCE(jsonb_agg((to_jsonb(a)-'cloud_item_id') || jsonb_build_object('is_current',
         ROW(a.title,a.content,a.tags,a.metadata) IS NOT DISTINCT FROM ROW(ci.title,ci.content,ci.tags,ci.metadata))
         ORDER BY a.saved_at DESC,a.id),'[]'::jsonb)
        FROM cloud_item_alternatives a WHERE a.cloud_item_id=ci.id) AS alternatives,
       (SELECT (to_jsonb(b)-'cloud_item_id') || jsonb_build_object('is_current',
         ROW(b.title,b.content,b.tags,b.metadata) IS NOT DISTINCT FROM ROW(ci.title,ci.content,ci.tags,ci.metadata))
        FROM cloud_item_baselines b WHERE b.cloud_item_id=ci.id) AS baseline,
       (SELECT count(*)::int FROM cloud_item_history h WHERE h.cloud_item_id=ci.id) AS history_count
     FROM cloud_items ci WHERE ci.id=$1 AND ci.user_id=$2`, [id,owner],
  );
  if (!res.rows.length) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ alternatives: res.rows[0].alternatives, baseline: res.rows[0].baseline, current_title: res.rows[0].current_title, history_count: res.rows[0].history_count });
}

export async function POST(req: NextRequest, { params }: Params) {
  const owner = await getAuthUserId(req);
  if (!owner) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  if (!(await isDbAvailable())) return NextResponse.json({ error: 'Database not available' }, { status: 503 });
  await ensureSchema();
  const { id } = await params;
  const { alternative_id, action } = await req.json();
  if (action === 'undo') {
    if (!isUuid(id)) return NextResponse.json({error:'Not found'}, {status:404});
    const result = await undoCardEdit(id, owner);
    if (result.kind === 'missing') return NextResponse.json({error:'Not found'}, {status:404});
    if (result.kind === 'empty') return NextResponse.json({error:'No history'}, {status:409});
    return NextResponse.json({item:result.item});
  }
  if (action === 'baseline') {
    if (!isUuid(id)) return NextResponse.json({error:'Not found'}, {status:404});
    const item = await activateAlternative(id,owner,null);
    if (!item) return NextResponse.json({error:'Not found'}, {status:404});
    return NextResponse.json({item});
  }
  if (!isUuid(id) || typeof alternative_id !== 'string' || !isUuid(alternative_id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const item = await activateAlternative(id,owner,alternative_id);
  if (!item) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ item });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const owner = await getAuthUserId(req);
  if (!owner) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  if (!(await isDbAvailable())) return NextResponse.json({ error: 'Database not available' }, { status: 503 });
  await ensureSchema();
  const { id } = await params;
  const altId = req.nextUrl.searchParams.get('alternative_id');
  if (!isUuid(id) || !isUuid(altId)) return NextResponse.json({error:'Not found'}, {status:404});
  const res = await query(
    `DELETE FROM cloud_item_alternatives a USING cloud_items ci
     WHERE a.id=$1 AND a.cloud_item_id=$2 AND ci.id=a.cloud_item_id AND ci.user_id=$3 RETURNING a.id`,
    [altId,id,owner],
  );
  if (!res.rows.length) return NextResponse.json({error:'Not found'}, {status:404});
  return NextResponse.json({success:true});
}
