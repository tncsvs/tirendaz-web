import { defineMiddleware } from 'astro:middleware';
import { getDb } from './db/database';

export const onRequest = defineMiddleware(async (context, next) => {
  const url = context.url;

  // 0. Strict Same-Origin CSRF Check on state-changing requests (proxy & localhost safe)
  const method = context.request.method.toUpperCase();
  if (method === 'POST' || method === 'PUT' || method === 'DELETE' || method === 'PATCH') {
    const origin = context.request.headers.get('origin');
    const host = context.request.headers.get('x-forwarded-host') || context.request.headers.get('host');
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          return new Response('Forbidden (Cross-site request blocked)', { status: 403 });
        }
      } catch {
        return new Response('Forbidden (Invalid Origin)', { status: 403 });
      }
    }
  }

  // 1. Legacy WordPress 301 Redirects (?page_id=XXX on /tr or /en)
  const pageIdParam = url.searchParams.get('page_id');
  if (pageIdParam && /^\d+$/.test(pageIdParam)) {
    const langMatch = url.pathname.match(/^\/(tr|en|hu|pl)\/?$/);
    if (langMatch) {
      const lang = langMatch[1];
      const db = getDb();
      const row = db
        .prepare(`SELECT slug FROM articles WHERE lang = ? AND legacy_id = ? AND status = 'published' LIMIT 1`)
        .get(lang, Number(pageIdParam)) as { slug: string } | undefined;

      if (row?.slug) {
        return context.redirect(`/${lang}/makaleler/${row.slug}`, 301);
      }
    }
  }

  const response = await next();

  // 2. Security Headers (OWASP baseline)
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  // Strict CSP allowing Google Fonts, Flickr legacy images, and Three.js inline module
  response.headers.set(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: https://www.tirendaz.com https://*.staticflickr.com https://live.staticflickr.com https://i.ytimg.com https://img.youtube.com",
      "frame-src https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  );

  return response;
});
