import type { APIRoute } from 'astro';

export const GET: APIRoute = async () => {
  const siteUrl = (process.env.SITE_URL || 'https://www.tirendaz.com').replace(/\/$/, '');

  const body = `# Tirendaz.com robots.txt
User-agent: *
Allow: /
Disallow: /yonetim/
Disallow: /api/admin/

# Allow AI Search & Citation Crawlers (GEO visibility)
User-agent: OAI-SearchBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

# Block bulk training scrapers
User-agent: CCBot
Disallow: /

User-agent: Bytespider
Disallow: /

Sitemap: ${siteUrl}/sitemap.xml
`;

  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' },
  });
};
