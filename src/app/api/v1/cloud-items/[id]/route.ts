import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/api-auth';
import { alternativeLabel, updateRetainingPrevious } from '@/lib/context-alternatives';
import { ensureSchema } from '@/lib/migrations';
import { query, isDbAvailable } from '@/lib/db';

type Params = { params: Promise<{ id: string }> };

export async function DELETE(req: NextRequest, { params }: Params) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (!(await isDbAvailable())) {
    return NextResponse.json({ error: 'Database not available' }, { status: 503 });
  }
  const { id } = await params;
  const res = await query('DELETE FROM cloud_items WHERE id=$1 AND user_id=$2', [id, userId]);
  if (!res.rowCount) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (!(await isDbAvailable())) {
    return NextResponse.json({ error: 'Database not available' }, { status: 503 });
  }

  const { id } = await params;
  const body = await req.json();
  const { title, content, tags, metadata } = body;

  const sets: string[] = ['updated_at = NOW()'];
  const vals: unknown[] = [];
  let i = 1;

  if (title !== undefined) { sets.push(`title = $${i++}`); vals.push(title); }
  if (content !== undefined) { sets.push(`content = $${i++}`); vals.push(content); }
  if (tags !== undefined) { sets.push(`tags = $${i++}`); vals.push(tags); }
  if (metadata !== undefined) { sets.push(`metadata = $${i++}`); vals.push(JSON.stringify(metadata)); }

  vals.push(id, userId);

  const sql = `UPDATE cloud_items SET ${sets.join(', ')} WHERE id = $${i++} AND user_id = $${i} RETURNING *`;
  await ensureSchema();
  const rows = body.retain_previous === true
    ? await updateRetainingPrevious(id, userId, alternativeLabel(body.alternative_label), async client => (await client.query(sql, vals)).rows)
    : (await query(sql, vals)).rows;

  if (!rows.length) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return NextResponse.json({ item: rows[0] });
}
