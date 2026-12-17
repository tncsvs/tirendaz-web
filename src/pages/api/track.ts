import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getDb } from '../../db/database';
import { sha256 } from '../../lib/auth';

const schema = z.object({
  articleId: z.number().int().positive(),
  lang: z.enum(['tr', 'en', 'hu', 'pl']),
  scrollDepth: z.number().int().min(0).max(100).default(0),
  readSeconds: z.number().int().min(0).max(7200).default(0),
  referrer: z.string().max(300).optional(),
});

const BOT_RE = /bot|crawl|spider|slurp|bingpreview|headless|curl|wget|python/i;

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const ua = request.headers.get('user-agent') || '';
  if (BOT_RE.test(ua)) {
    return new Response(null, { status: 204 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return new Response(null, { status: 400 });
  }

  // Cookieless, KVKK/GDPR-compliant daily rotating visitor hash (never stores IP)
  const daySalt = new Date().toISOString().slice(0, 10) + (process.env.SESSION_SECRET || 'tirendaz-salt');
  const visitorHash = sha256(`${clientAddress || 'anon'}|${ua}|${daySalt}`).slice(0, 24);
  const country = (request.headers.get('cf-ipcountry') || '').slice(0, 8);

  const db = getDb();
  const existing = db.prepare(`
    SELECT id, scroll_depth, read_seconds FROM page_views
    WHERE article_id = ? AND visitor_hash = ? AND date(created_at) = date('now')
    LIMIT 1
  `).get(parsed.data.articleId, visitorHash) as { id: number; scroll_depth: number; read_seconds: number } | undefined;

  if (existing) {
    db.prepare(`
      UPDATE page_views
      SET scroll_depth = MAX(scroll_depth, ?), read_seconds = MAX(read_seconds, ?)
      WHERE id = ?
    `).run(parsed.data.scrollDepth, parsed.data.readSeconds, existing.id);
  } else {
    db.prepare(`
      INSERT INTO page_views (article_id, lang, visitor_hash, referrer, country, scroll_depth, read_seconds)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      parsed.data.articleId,
      parsed.data.lang,
      visitorHash,
      (parsed.data.referrer || '').slice(0, 200),
      country,
      parsed.data.scrollDepth,
      parsed.data.readSeconds
    );
  }

  return new Response(null, { status: 204 });
};
