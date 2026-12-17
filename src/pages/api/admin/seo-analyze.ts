import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getAuthenticatedAdmin } from '../../../lib/auth';
import { analyzeArticleSeo } from '../../../lib/seo-assistant';
import { getDb } from '../../../db/database';

const schema = z.object({
  articleId: z.number().int().optional(),
  lang: z.enum(['tr', 'en', 'hu', 'pl']).default('tr'),
  title: z.string().max(300).default(''),
  slug: z.string().max(200).default(''),
  subtitle: z.string().max(600).default(''),
  tldr: z.string().max(1000).default(''),
  contentMd: z.string().max(200000).default(''),
  focusKeyword: z.string().max(120).default(''),
  metaTitle: z.string().max(200).default(''),
  metaDescription: z.string().max(400).default(''),
});

export const POST: APIRoute = async ({ request, cookies }) => {
  const admin = getAuthenticatedAdmin(cookies);
  if (!admin) {
    return new Response(JSON.stringify({ error: 'Yetkisiz erişim' }), { status: 401 });
  }

  const db = getDb();
  const setting = db.prepare(`SELECT value FROM site_settings WHERE key = 'seo_assistant_enabled'`).get() as { value: string } | undefined;
  if (setting?.value === 'false') {
    return new Response(JSON.stringify({ enabled: false }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Geçersiz JSON' }), { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return new Response(JSON.stringify({ error: 'Geçersiz veri', details: parsed.error.flatten() }), { status: 400 });
  }

  const result = analyzeArticleSeo(parsed.data);
  return new Response(JSON.stringify({ enabled: true, ...result }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
