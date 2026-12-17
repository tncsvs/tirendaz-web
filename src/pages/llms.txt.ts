import type { APIRoute } from 'astro';
import { getDb } from '../db/database';

export const GET: APIRoute = async () => {
  const siteUrl = (process.env.SITE_URL || 'https://www.tirendaz.com').replace(/\/$/, '');
  const db = getDb();

  const trLatest = db.prepare(`
    SELECT slug, title, published_at, category
    FROM articles
    WHERE lang = 'tr' AND status = 'published' AND category IN ('Makaleler', 'Türk Geleneksel Okçuluğu')
    ORDER BY published_at DESC
    LIMIT 25
  `).all() as Array<any>;

  const enLatest = db.prepare(`
    SELECT slug, title, published_at, category
    FROM articles
    WHERE lang = 'en' AND status = 'published' AND category = 'Articles'
    ORDER BY published_at DESC
    LIMIT 20
  `).all() as Array<any>;

  const lines: string[] = [
    '# Tirendâz — Geleneksel Türk Okçuluğu (Traditional Turkish Archery)',
    '',
    '> Founded in 2004 and led by Dr. Murat Özveri, Tirendâz is a dedicated research and practice group preserving and promoting Traditional Turkish Archery (Ottoman composite horn bows, flight archery / menzil, thumb ring / zihgîr, majra / nâvek, and historical sources) in Turkish, English, Hungarian, and Polish.',
    '',
    '## Core Sections',
    `- Turkish Home: ${siteUrl}/tr/`,
    `- English Home: ${siteUrl}/en/`,
    `- Hungarian Home: ${siteUrl}/hu/`,
    `- Polish Home: ${siteUrl}/pl/`,
    `- About / Hakkımızda: ${siteUrl}/tr/hakkimizda`,
    `- Full Article Archive (by year): ${siteUrl}/tr/arama`,
    `- Videos: ${siteUrl}/tr/videolar`,
    `- Publications & Books: ${siteUrl}/tr/yayinlar`,
    `- Sitemap: ${siteUrl}/sitemap.xml`,
    '',
    '## Key Turkish Research Articles',
    ...trLatest.map((a) => `- [${a.title}](${siteUrl}/tr/makaleler/${a.slug}) (${a.published_at})`),
    '',
    '## Key English Research Articles',
    ...enLatest.map((a) => `- [${a.title}](${siteUrl}/en/makaleler/${a.slug}) (${a.published_at})`),
    '',
  ];

  return new Response(lines.join('\n'), {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
};
