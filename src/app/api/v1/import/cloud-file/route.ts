import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/api-auth';
import { getClient, isDbAvailable } from '@/lib/db';
import { ensureSchema } from '@/lib/migrations';
import { parseCloudFile, KIND_TO_TYPE, MAX_CLOUD_FILE_BYTES } from '@/lib/cloud-file';
import { isUuid } from '@/lib/uuid';

/**
 * POST /api/v1/import/cloud-file — opens a .cloud.json file (the body is the file itself) as a new
 * project, with every element, quote, tag, association and image address it holds. No AI is used.
 * ?project_id=<id> adds the elements to that project instead of making a new one.
 * → { project: { id, title, created }, imported: <count> }
 */
export async function POST(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  if (!(await isDbAvailable())) return NextResponse.json({ error: 'Database not available' }, { status: 503 });
  try { await ensureSchema(); } catch { return NextResponse.json({ error: 'Database schema is not ready' }, { status: 503 }); }

  let raw: unknown;
  try {
    if (Number(req.headers.get('content-length')) > MAX_CLOUD_FILE_BYTES) {
      return NextResponse.json({ error: 'Cloud file exceeds 8 MB' }, { status: 413 });
    }
    const text = await req.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_CLOUD_FILE_BYTES) return NextResponse.json({ error: 'Cloud file exceeds 8 MB' }, { status: 413 });
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    return NextResponse.json({ error: 'This file is not valid JSON, so it is not a cloud file.' }, { status: 400 });
  }
  const parsed = parseCloudFile(raw);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { cloud, elements } = parsed.file;

  const into = req.nextUrl.searchParams.get('project_id');
  if (into && !isUuid(into)) return NextResponse.json({ error: 'Invalid project_id' }, { status: 400 });

  const client = await getClient().catch(() => null);
  if (!client) return NextResponse.json({ error: 'Database temporarily unavailable' }, { status: 503 });
  try {
    await client.query('BEGIN');
    let project: { id: string; title: string };
    let created = false;
    if (into) {
      const own = (await client.query('SELECT id, title FROM projects WHERE id = $1 AND user_id = $2 FOR UPDATE', [into, userId])).rows[0] as { id: string; title: string } | undefined;
      if (!own) {
        await client.query('ROLLBACK');
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }
      project = own;
    } else {
      const { title, description, illustration_style, slug: _slug, url: _url, ...sourceMeta } = cloud;
      void _slug; void _url;
      project = (await client.query(
        'INSERT INTO projects (user_id, title, description, illustration_style, cloud_file_meta) VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING id, title',
        [userId, title, description ?? '', illustration_style ?? null, JSON.stringify(sourceMeta)]
      )).rows[0] as { id: string; title: string };
      created = true;
    }

    // Keep file order within each kind. One transaction prevents a failed later batch from
    // leaving half an imported project, and FOR UPDATE serializes append imports into a project.
    const next: Record<string, number> = {};
    for (const r of (await client.query(
      'SELECT cloud_type, COALESCE(MAX(sort_order), -1) + 1 AS n FROM cloud_items WHERE user_id = $1 AND project_id = $2 GROUP BY cloud_type',
      [userId, project.id]
    )).rows as { cloud_type: string; n: number }[]) next[r.cloud_type] = Number(r.n);

    const CHUNK = 100;
    let imported = 0;
    for (let at = 0; at < elements.length; at += CHUNK) {
      const values: unknown[] = [];
      const rows = elements.slice(at, at + CHUNK).map((e, i) => {
        const type = KIND_TO_TYPE[e.kind];
        const order = next[type] ?? 0;
        next[type] = order + 1;
        const { tags, ...meta } = (e.metadata ?? {}) as Record<string, unknown>;
        const tagList = Array.isArray(tags) ? tags.filter((t): t is string => typeof t === 'string') : [];
        values.push(userId, project.id, type, e.title, e.text, tagList, JSON.stringify({ ...meta, ...(e.image ? { image: e.image } : {}) }), order);
        const b = i * 8;
        return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}::jsonb, $${b + 8}, 'cloud_file')`;
      });
      const r = await client.query(
        `INSERT INTO cloud_items (user_id, project_id, cloud_type, title, content, tags, metadata, sort_order, source_type) VALUES ${rows.join(', ')}`,
        values
      );
      imported += r.rowCount ?? rows.length;
    }
    await client.query('COMMIT');
    return NextResponse.json({ project: { ...project, created }, imported });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Cloud file import failed:', err);
    return NextResponse.json({ error: 'Cloud file could not be imported; no partial import was saved.' }, { status: 500 });
  } finally {
    client.release();
  }
}
