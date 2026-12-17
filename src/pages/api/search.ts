import type { APIRoute } from 'astro';
import { getDb, normalizeTurkishForFts } from '../../db/database';
import { isValidLang } from '../../i18n/translations';

export const GET: APIRoute = async ({ url }) => {
  const langParam = url.searchParams.get('lang') || 'tr';
  const lang = isValidLang(langParam) ? langParam : 'tr';
  const q = (url.searchParams.get('q') || '').trim().slice(0, 100);

  if (q.length < 2) {
    return new Response(JSON.stringify({ items: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const clean = normalizeTurkishForFts(q);
  if (!clean) {
    return new Response(JSON.stringify({ items: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const expr = clean
    .split(' ')
    .filter(Boolean)
    .map((w) => `"${w}"*`)
    .join(' ');

  const db = getDb();
  let items: Array<any> = [];
  try {
    items = db.prepare(`
      SELECT a.slug, a.title, a.category, a.published_at, a.reading_time_min, au.name AS author_name
      FROM articles_fts f
      JOIN articles a ON a.id = f.rowid
      LEFT JOIN authors au ON au.id = a.author_id
      WHERE articles_fts MATCH ? AND a.lang = ? AND a.status = 'published'
      ORDER BY bm25(articles_fts, 10.0, 5.0, 4.0, 1.0, 3.0, 2.0)
      LIMIT 8
    `).all(expr, lang) as Array<any>;
  } catch {
    items = [];
  }

  return new Response(JSON.stringify({ items }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
