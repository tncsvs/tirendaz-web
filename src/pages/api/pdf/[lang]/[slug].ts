import type { APIRoute } from 'astro';
import { createRequire } from 'node:module';
import { getDb } from '../../../../db/database';
import { isValidLang } from '../../../../i18n/translations';
import { buildApa7Citation } from '../../../../lib/markdown';

const require = createRequire(import.meta.url);
const PdfPrinter = require('pdfmake');
const vfsFonts = require('pdfmake/build/vfs_fonts');

const vfs = vfsFonts.pdfMake ? vfsFonts.pdfMake.vfs : vfsFonts;
const fonts = {
  Roboto: {
    normal: Buffer.from(vfs['Roboto-Regular.ttf'], 'base64'),
    bold: Buffer.from(vfs['Roboto-Medium.ttf'], 'base64'),
    italics: Buffer.from(vfs['Roboto-Italic.ttf'], 'base64'),
    bolditalics: Buffer.from(vfs['Roboto-MediumItalic.ttf'], 'base64'),
  },
};

function stripToParagraphs(raw: string): Array<{ type: 'h' | 'p'; text: string }> {
  const clean = (raw || '')
    .replace(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi, '\n\n## $1\n\n')
    .replace(/<\/(?:p|div|li|blockquote)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"');

  const blocks = clean.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return blocks.map((b) => {
    const hm = b.match(/^#{1,4}\s+(.*)$/);
    if (hm) return { type: 'h', text: hm[1].trim() };
    return { type: 'p', text: b.replace(/\s+/g, ' ').trim() };
  });
}

export const GET: APIRoute = async ({ params }) => {
  const { lang, slug } = params;
  if (!isValidLang(lang) || !slug) {
    return new Response('Geçersiz istek', { status: 400 });
  }

  const db = getDb();
  const article = db.prepare(`
    SELECT a.*, au.name AS author_name, au.affiliation AS author_affiliation, au.email AS author_email
    FROM articles a
    LEFT JOIN authors au ON au.id = a.author_id
    WHERE a.lang = ? AND a.slug = ? AND a.status = 'published'
    LIMIT 1
  `).get(lang, slug) as any;

  if (!article) {
    return new Response('Makale bulunamadı', { status: 404 });
  }

  const siteUrl = (process.env.SITE_URL || 'https://www.tirendaz.com').replace(/\/$/, '');
  const articleUrl = `${siteUrl}/${lang}/makaleler/${article.slug}`;
  const apa = buildApa7Citation({
    authorName: article.author_name || 'Tirendâz Geleneksel Türk Okçuluğu',
    publishedAt: article.published_at,
    title: article.title,
    url: articleUrl,
    lang,
  });

  const blocks = stripToParagraphs(article.content_md);
  const content: any[] = [
    {
      text: 'TİRENDÂZ · GELENEKSEL TÜRK OKÇULUĞU',
      fontSize: 9,
      bold: true,
      color: '#1E4D3B',
      margin: [0, 0, 0, 6],
    },
    {
      text: article.title,
      fontSize: 19,
      bold: true,
      color: '#1D2124',
      margin: [0, 0, 0, 8],
    },
    {
      text: `${article.author_name || 'Tirendâz'}${article.author_affiliation ? ` — ${article.author_affiliation}` : ''}  |  ${article.published_at}  |  ${article.category}`,
      fontSize: 9.5,
      color: '#525B63',
      margin: [0, 0, 0, 14],
    },
  ];

  if (article.tldr) {
    content.push({
      table: {
        widths: ['*'],
        body: [[{
          text: [{ text: 'Özet: ', bold: true, color: '#1E4D3B' }, article.tldr],
          fontSize: 10,
          color: '#2A3035',
          margin: [8, 6, 8, 6],
        }]],
      },
      layout: {
        fillColor: () => '#F4F4F0',
        hLineColor: () => '#E0E2DC',
        vLineColor: () => '#1E4D3B',
        vLineWidth: (i: number) => (i === 0 ? 3 : 0),
        hLineWidth: () => 0.5,
      },
      margin: [0, 0, 0, 14],
    });
  }

  for (const b of blocks) {
    if (b.type === 'h') {
      content.push({ text: b.text, fontSize: 13.5, bold: true, color: '#1E4D3B', margin: [0, 12, 0, 5] });
    } else {
      content.push({ text: b.text, fontSize: 10.5, lineHeight: 1.45, color: '#1D2124', margin: [0, 0, 0, 8], alignment: 'justify' });
    }
  }

  content.push({
    margin: [0, 18, 0, 0],
    table: {
      widths: ['*'],
      body: [[{
        stack: [
          { text: 'Kaynak Gösterimi (APA 7)', bold: true, fontSize: 9.5, color: '#1E4D3B', margin: [0, 0, 0, 4] },
          { text: apa, fontSize: 9, color: '#374151' },
        ],
        margin: [8, 6, 8, 6],
      }]],
    },
    layout: {
      fillColor: () => '#F8F7F4',
      hLineColor: () => '#DCD9CE',
      vLineColor: () => '#DCD9CE',
    },
  });

  const docDefinition: any = {
    pageSize: 'A4',
    pageMargins: [48, 52, 48, 52],
    watermark: { text: 'tirendaz.com', color: '#1E4D3B', opacity: 0.06, bold: true, italics: false },
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        { text: articleUrl, fontSize: 8, color: '#6B7280', margin: [48, 12, 0, 0] },
        { text: `${currentPage} / ${pageCount}`, fontSize: 8, color: '#6B7280', alignment: 'right', margin: [0, 12, 48, 0] },
      ],
    }),
    content,
    defaultStyle: { font: 'Roboto' },
  };

  const printer = new PdfPrinter(fonts);
  const pdfDoc = printer.createPdfKitDocument(docDefinition);

  const chunks: Buffer[] = [];
  const pdfBuffer: Buffer = await new Promise((resolve, reject) => {
    pdfDoc.on('data', (chunk: Buffer) => chunks.push(chunk));
    pdfDoc.on('end', () => resolve(Buffer.concat(chunks)));
    pdfDoc.on('error', reject);
    pdfDoc.end();
  });

  // Record PDF download for Admin Traffic Panel & cache size
  try {
    db.prepare(`INSERT INTO pdf_downloads (article_id, lang) VALUES (?, ?)`).run(article.id, lang);
    const sizeKb = Math.max(1, Math.round(pdfBuffer.length / 1024));
    if (article.pdf_size_kb !== sizeKb) {
      db.prepare(`UPDATE articles SET pdf_size_kb = ? WHERE id = ?`).run(sizeKb, article.id);
    }
  } catch {}

  const safeFilename = `tirendaz-${article.slug.replace(/[^a-z0-9-]/gi, '')}.pdf`;
  return new Response(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
