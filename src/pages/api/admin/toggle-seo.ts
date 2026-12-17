import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getAuthenticatedAdmin, logAudit } from '../../../lib/auth';
import { getDb } from '../../../db/database';

const schema = z.object({ enabled: z.boolean() });

export const POST: APIRoute = async ({ request, cookies }) => {
  const admin = getAuthenticatedAdmin(cookies);
  if (!admin) {
    return new Response(JSON.stringify({ error: 'Yetkisiz erişim' }), { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Geçersiz JSON' }), { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return new Response(JSON.stringify({ error: 'Geçersiz veri' }), { status: 400 });
  }

  const db = getDb();
  db.prepare(`INSERT OR REPLACE INTO site_settings (key, value) VALUES ('seo_assistant_enabled', ?)`)
    .run(parsed.data.enabled ? 'true' : 'false');

  logAudit(admin.id, 'toggle_seo_assistant', 'setting', 'seo_assistant_enabled', String(parsed.data.enabled));

  return new Response(JSON.stringify({ ok: true, enabled: parsed.data.enabled }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
