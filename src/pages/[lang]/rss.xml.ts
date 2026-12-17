import type { APIRoute } from 'astro';
import { getDb } from '../../db/database';
import { isValidLang, t } from '../../i18n/translations';

function esc(s: string): string {
  return (s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export const GET: APIRoute = async ({ params }) => {
  const lang = params.lang;
  if (!isValidLang(lang)) return new Response('Not found', { status: 404 });

  const siteUrl = (process.env.SITE_URL || 'https://www.tirendaz.com').replace(/\/$/, '');
  const db = getDb();

  const items = db.prepare(`
    SELECT a.slug, a.title, a.subtitle, a.published_at, a.category, au.name AS author_name
    FROM articles a
    LEFT JOIN authors au ON au.id = a.author_id
    WHERE a.lang = ? AND a.status = 'published'
    ORDER BY a.published_at DESC, a.id DESC
    LIMIT 30
  `).all(lang) as Array<any>;

  // Summary-only RSS 2.0 (prevents full-text RSS scraping)
  const itemsXml = items.map((a) => {
    const link = `${siteUrl}/${lang}/makaleler/${a.slug}`;
    const pubDate = new Date((a.published_at || '2026-01-01') + 'T09:00:00Z').toUTCString();
    return `    <item>
      <title>${esc(a.title)}</title>
      <link>${esc(link)}</link>
      <guid isPermaLink="true">${esc(link)}</guid>
      <pubDate>${esc(pubDate)}</pubDate>
      <category>${esc(a.category)}</category>
      <description>${esc(a.subtitle || '')}</description>
    </item>`;
  }).join('\n');

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Tirendâz — ${esc(t(lang, 'siteTag'))}</title>
    <link>${esc(`${siteUrl}/${lang}/`)}</link>
    <description>${esc(t(lang, 'heroSubtitle'))}</description>
    <language>${lang}</language>
${itemsXml}
  </channel>
</rss>`;

  return new Response(rss, {
    status: 200,
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=1800' },
  });
};
