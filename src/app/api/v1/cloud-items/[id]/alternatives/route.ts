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
    `SELECT ci.id, COALESCE(jsonb_agg(to_jsonb(a) - 'cloud_item_id' ORDER BY a.saved_at DESC, a.id) FILTER (WHERE a.id IS NOT NULL),'[]'::jsonb) AS alternatives, (SELECT count(*)::int FROM cloud_item_history h WHERE h.cloud_item_id=ci.id) AS history_count
     FROM cloud_items ci LEFT JOIN cloud_item_alternatives a ON a.cloud_item_id=ci.id
     WHERE ci.id=$1 AND ci.user_id=$2 GROUP BY ci.id`, [id,owner],
  );
  if (!res.rows.length) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ alternatives: res.rows[0].alternatives, history_count: res.rows[0].history_count });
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
