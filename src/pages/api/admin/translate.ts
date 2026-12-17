import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getAuthenticatedAdmin, logAudit } from '../../../lib/auth';
import { getDb } from '../../../db/database';
import { slugifyForLang, translateWithTerminology } from '../../../lib/translator';
import type { Lang } from '../../../i18n/translations';

const schema = z.object({
  articleId: z.number().int().positive(),
  targetLang: z.enum(['tr', 'en', 'hu', 'pl']),
});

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
    return new Response(JSON.stringify({ error: 'Geçersiz parametre' }), { status: 400 });
  }

  const { articleId, targetLang } = parsed.data;
  const db = getDb();

  const src = db.prepare(`SELECT * FROM articles WHERE id = ? LIMIT 1`).get(articleId) as any;
  if (!src) {
    return new Response(JSON.stringify({ error: 'Kaynak makale bulunamadı' }), { status: 404 });
  }

  if (src.lang === targetLang) {
    return new Response(JSON.stringify({ error: 'Kaynak ve hedef dil aynı olamaz' }), { status: 400 });
  }

  // Check if a translation in targetLang already exists for this group_id
  const existing = db.prepare(`SELECT id FROM articles WHERE group_id = ? AND lang = ? LIMIT 1`)
    .get(src.group_id, targetLang) as { id: number } | undefined;

  if (existing) {
    return new Response(
      JSON.stringify({
        ok: true,
        alreadyExists: true,
        articleId: existing.id,
        editUrl: `/yonetim/makaleler/duzenle?id=${existing.id}`,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const fromLang = src.lang as Lang;

  // Terminology-protected free translation (zero LLM)
  const [trTitle, trSubtitle, trTldr, trContent, trCategory, trCoverCap] = await Promise.all([
    translateWithTerminology(src.title || '', fromLang, targetLang),
    translateWithTerminology(src.subtitle || '', fromLang, targetLang),
    translateWithTerminology(src.tldr || '', fromLang, targetLang),
    translateWithTerminology(src.content_md || '', fromLang, targetLang),
    translateWithTerminology(src.category || '', fromLang, targetLang),
    translateWithTerminology(src.cover_caption || '', fromLang, targetLang),
  ]);

  // Translate EXARC margin pull-quotes & photo captions too
  let translatedMargins = '[]';
  try {
    const items = JSON.parse(src.margin_items_json || '[]');
    const outItems = [];
    for (const item of items) {
      outItems.push({
        ...item,
        text: item.text ? await translateWithTerminology(item.text, fromLang, targetLang) : undefined,
        source: item.source ? await translateWithTerminology(item.source, fromLang, targetLang) : undefined,
        caption: item.caption ? await translateWithTerminology(item.caption, fromLang, targetLang) : undefined,
      });
    }
    translatedMargins = JSON.stringify(outItems);
  } catch {}

  let slug = slugifyForLang(trTitle);
  const slugTaken = db.prepare(`SELECT id FROM articles WHERE lang = ? AND slug = ?`).get(targetLang, slug);
  if (slugTaken) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

  const info = db.prepare(`
    INSERT INTO articles (
      group_id, lang, slug, title, subtitle, tldr, content_md,
      margin_items_json, cover_image, cover_caption, category, tags_json,
      author_id, focus_keyword, meta_title, meta_description, status,
      published_at, reading_time_min
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
  `).run(
    src.group_id,
    targetLang,
    slug,
    trTitle,
    trSubtitle,
    trTldr,
    trContent,
    translatedMargins,
    src.cover_image || '',
    trCoverCap,
    trCategory,
    src.tags_json || '[]',
    src.author_id || null,
    '',
    trTitle.slice(0, 60),
    trSubtitle.slice(0, 155),
    src.published_at || new Date().toISOString().slice(0, 10),
    src.reading_time_min || 5
  );

  const newId = Number(info.lastInsertRowid);
  logAudit(admin.id, 'auto_translate_article', 'article', String(newId), `${fromLang} -> ${targetLang} (from #${src.id})`);

  return new Response(
    JSON.stringify({
      ok: true,
      articleId: newId,
      editUrl: `/yonetim/makaleler/duzenle?id=${newId}`,
    }),
    { status: 201, headers: { 'Content-Type': 'application/json' } }
  );
};
