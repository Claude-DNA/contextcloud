import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/api-auth';
import { query, isDbAvailable } from '@/lib/db';
import { ensureSchema } from '@/lib/migrations';

// GET /api/v1/projects — all projects for the logged-in user with item counts
export async function GET(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  if (!(await isDbAvailable())) {
    return NextResponse.json({ error: 'Database temporarily unavailable', projects: [] }, { status: 503 });
  }

  await ensureSchema().catch(() => {});

  const res = await query(
    `SELECT p.id, p.title, p.description, p.created_at, p.cloud_slug, p.cloud_published_at,
            COALESCE(c.item_count, 0)::int AS item_count
     FROM projects p
     LEFT JOIN (
       SELECT project_id, COUNT(*) AS item_count
       FROM cloud_items
       WHERE project_id IS NOT NULL AND user_id = $1
       GROUP BY project_id
     ) c ON c.project_id = p.id
     WHERE p.user_id = $1
     ORDER BY p.created_at ASC`,
    [userId]
  );

  return NextResponse.json({ projects: res.rows });
}

// POST /api/v1/projects — create a project
export async function POST(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  if (!(await isDbAvailable())) {
    return NextResponse.json({ error: 'Database not available' }, { status: 503 });
  }

  await ensureSchema().catch(() => {});

  const body = await req.json();
  const { title, description = '' } = body;

  if (!title?.trim()) {
    return NextResponse.json({ error: 'Title is required' }, { status: 400 });
  }

  const res = await query(
    `INSERT INTO projects (user_id, title, description)
     VALUES ($1, $2, $3) RETURNING *`,
    [userId, title.trim(), description]
  );

  return NextResponse.json({ project: res.rows[0] }, { status: 201 });
}
