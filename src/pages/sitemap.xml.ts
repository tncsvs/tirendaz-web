import type { APIRoute } from 'astro';
import { getDb } from '../db/database';
import { SUPPORTED_LANGS } from '../i18n/translations';

function escXml(s: string): string {
  return (s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = async () => {
  const siteUrl = (process.env.SITE_URL || 'https://www.tirendaz.com').replace(/\/$/, '');
  const db = getDb();

  const articles = db.prepare(`
    SELECT group_id, lang, slug, updated_at, published_at
    FROM articles
    WHERE status = 'published'
    ORDER BY published_at DESC
  `).all() as Array<{ group_id: string; lang: string; slug: string; updated_at: string; published_at: string }>;

  const authors = db.prepare(`SELECT slug, updated_at FROM authors ORDER BY id ASC`).all() as Array<{ slug: string; updated_at: string }>;

  // Group translations by group_id for xhtml:link hreflang alternates
  const byGroup = new Map<string, Array<{ lang: string; slug: string }>>();
  for (const a of articles) {
    if (!byGroup.has(a.group_id)) byGroup.set(a.group_id, []);
    byGroup.get(a.group_id)!.push({ lang: a.lang, slug: a.slug });
  }

  const urls: string[] = [];

  // Static hub pages in 4 languages
  const hubs = ['', 'arama', 'videolar', 'haberler', 'galeriler', 'yayinlar', 'hakkimizda'];
  for (const hub of hubs) {
    const suffix = hub ? `/${hub}` : '/';
    const altLinks = SUPPORTED_LANGS.map(
      (l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${escXml(`${siteUrl}/${l}${suffix}`)}" />`
    ).join('\n');

    for (const lang of SUPPORTED_LANGS) {
      urls.push(
        `  <url>\n    <loc>${escXml(`${siteUrl}/${lang}${suffix}`)}</loc>\n${altLinks}\n    <changefreq>weekly</changefreq>\n    <priority>${hub === '' ? '1.0' : '0.8'}</priority>\n  </url>`
      );
    }
  }

  // Published articles with linked hreflang alternates
  for (const a of articles) {
    const loc = `${siteUrl}/${a.lang}/makaleler/${a.slug}`;
    const siblings = byGroup.get(a.group_id) || [];
    const altLinks = siblings.length > 1
      ? '\n' + siblings.map((s) => `    <xhtml:link rel="alternate" hreflang="${s.lang}" href="${escXml(`${siteUrl}/${s.lang}/makaleler/${s.slug}`)}" />`).join('\n')
      : '';
    const lastmod = (a.updated_at || a.published_at || '').slice(0, 10);
    urls.push(
      `  <url>\n    <loc>${escXml(loc)}</loc>${altLinks}${lastmod ? `\n    <lastmod>${escXml(lastmod)}</lastmod>` : ''}\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`
    );
  }

  // Author profiles
  for (const au of authors) {
    urls.push(
      `  <url>\n    <loc>${escXml(`${siteUrl}/tr/yazarlar/${au.slug}`)}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.5</priority>\n  </url>`
    );
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
