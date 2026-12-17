import type { APIRoute } from 'astro';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import { getAuthenticatedAdmin, logAudit } from '../../../lib/auth';

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB

function mimeToExt(mime: string): string {
  if (/jpeg|jpg/i.test(mime)) return 'jpg';
  if (/png/i.test(mime)) return 'png';
  if (/webp/i.test(mime)) return 'webp';
  if (/gif/i.test(mime)) return 'gif';
  return 'png';
}

function htmlToOrderedMarkdown(html: string): string {
  let s = html || '';
  s = s.replace(/<img[^>]*src=["']([^"']+)["'][^>]*?(?:alt=["']([^"']*)["'])?[^>]*\/?>/gi, (_m, src, alt) => {
    return `\n\n![${(alt || 'Görsel').trim()}](${src})\n\n`;
  });
  s = s.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_m, i) => `\n\n## ${i.replace(/<[^>]+>/g, '').trim()}\n\n`);
  s = s.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_m, i) => `\n\n## ${i.replace(/<[^>]+>/g, '').trim()}\n\n`);
  s = s.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_m, i) => `\n\n### ${i.replace(/<[^>]+>/g, '').trim()}\n\n`);
  s = s.replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_m, i) => `**${i.replace(/<[^>]+>/g, '').trim()}**`);
  s = s.replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_m, i) => `*${i.replace(/<[^>]+>/g, '').trim()}*`);
  s = s.replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, i) => `[${i.replace(/<[^>]+>/g, '').trim()}](${href})`);
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, i) => `\n- ${i.replace(/<[^>]+>/g, '').trim()}`);
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, i) => `\n\n> ${i.replace(/<[^>]+>/g, '').trim()}\n\n`);
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(?:p|div|ul|ol|tr)>/gi, '\n\n');
  s = s.replace(/<[^>]+>/g, '');
  s = s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return s;
}

/**
 * Extracts raw JPEG streams (SOI 0xFFD8 .. EOI 0xFFD9) embedded in a PDF buffer in strict file/page order.
 */
function extractJpegsFromPdfBuffer(buf: Buffer, batchId: string, uploadDir: string): string[] {
  const urls: string[] = [];
  let idx = 0;
  let seq = 1;
  while (idx < buf.length - 4) {
    const start = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]), idx);
    if (start === -1) break;
    const end = buf.indexOf(Buffer.from([0xff, 0xd9]), start + 3);
    if (end === -1) break;
    const slice = buf.subarray(start, end + 2);
    // Ignore tiny metadata thumbnails (< 4 KB)
    if (slice.length > 4096) {
      const fname = `pdf-${batchId}-${String(seq).padStart(2, '0')}.jpg`;
      fs.writeFileSync(path.join(uploadDir, fname), slice);
      urls.push(`/uploads/${fname}`);
      seq++;
    }
    idx = end + 2;
  }
  return urls;
}

export const POST: APIRoute = async ({ request, cookies }) => {
  const admin = getAuthenticatedAdmin(cookies);
  if (!admin) {
    return new Response(JSON.stringify({ error: 'Yetkisiz erişim' }), { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return new Response(JSON.stringify({ error: 'Geçersiz form verisi' }), { status: 400 });
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return new Response(JSON.stringify({ error: 'Dosya seçilmedi' }), { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return new Response(JSON.stringify({ error: 'Dosya en fazla 25 MB olabilir' }), { status: 400 });
  }

  const nameLower = (file.name || '').toLowerCase();
  const buf = Buffer.from(await file.arrayBuffer());
  const uploadDir = path.resolve(process.cwd(), 'public', 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  const batchId = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const defaultTitle = file.name.replace(/\.(docx|pdf)$/i, '').replace(/[_-]+/g, ' ').trim();

  // 1. WORD (.docx) — Exact paragraph & image order preserved via Mammoth
  if (nameLower.endsWith('.docx')) {
    let imgSeq = 0;
    const extractedImages: string[] = [];

    const result = await mammoth.convertToHtml(
      { buffer: buf },
      {
        convertImage: mammoth.images.imgElement(async (image) => {
          imgSeq++;
          const imgBuf = await image.read();
          const ext = mimeToExt(image.contentType || 'image/png');
          const fname = `docx-${batchId}-${String(imgSeq).padStart(2, '0')}.${ext}`;
          fs.writeFileSync(path.join(uploadDir, fname), imgBuf);
          const url = `/uploads/${fname}`;
          extractedImages.push(url);
          return { src: url, alt: `Görsel ${imgSeq}` };
        }),
      }
    );

    const contentMd = htmlToOrderedMarkdown(result.value);
    const firstHeading = contentMd.match(/^##\s+(.+)$/m)?.[1]?.trim();

    logAudit(admin.id, 'import_docx', 'article', batchId, `${file.name} (${extractedImages.length} görsel)`);

    return new Response(
      JSON.stringify({
        ok: true,
        format: 'docx',
        title: firstHeading || defaultTitle,
        contentMd,
        contentHtml: result.value,
        coverImage: extractedImages[0] || '',
        extractedImages,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // 2. PDF (.pdf) — Strict page-order text extraction + embedded JPEG extraction
  if (nameLower.endsWith('.pdf')) {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true });
    const pdfDoc = await loadingTask.promise;

    const extractedImages = extractJpegsFromPdfBuffer(buf, batchId, uploadDir);
    const pageBlocks: string[] = [];

    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p);
      const tc = await page.getTextContent();
      let lastY: number | null = null;
      let pageText = '';
      for (const item of tc.items as any[]) {
        const y = item.transform?.[5];
        if (lastY !== null && typeof y === 'number' && Math.abs(y - lastY) > 14) {
          pageText += '\n\n';
        } else if (pageText && !pageText.endsWith(' ') && !pageText.endsWith('\n')) {
          pageText += ' ';
        }
        pageText += item.str || '';
        if (typeof y === 'number') lastY = y;
      }
      let block = pageText.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

      // Distribute extracted images in order across pages
      const imgsPerPage = Math.ceil(extractedImages.length / Math.max(1, pdfDoc.numPages));
      const sliceImgs = extractedImages.slice((p - 1) * imgsPerPage, p * imgsPerPage);
      for (let k = 0; k < sliceImgs.length; k++) {
        const globalIdx = (p - 1) * imgsPerPage + k + 1;
        block += `\n\n![Görsel ${globalIdx}](${sliceImgs[k]})`;
      }
      if (block) pageBlocks.push(block);
    }

    const contentMd = pageBlocks.join('\n\n').trim();
    const contentHtml = pageBlocks
      .map((blk) =>
        blk
          .split(/\n\n+/)
          .map((p) => {
            const imgM = p.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
            if (imgM) return `<p><img src="${imgM[2]}" alt="${imgM[1]}" /></p>`;
            return `<p>${p.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`;
          })
          .join('')
      )
      .join('');
    logAudit(admin.id, 'import_pdf', 'article', batchId, `${file.name} (${pdfDoc.numPages} sayfa, ${extractedImages.length} görsel)`);

    return new Response(
      JSON.stringify({
        ok: true,
        format: 'pdf',
        title: defaultTitle,
        contentMd,
        contentHtml,
        coverImage: extractedImages[0] || '',
        extractedImages,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }

  return new Response(JSON.stringify({ error: 'Yalnızca .docx (Word) veya .pdf dosyaları desteklenir.' }), { status: 400 });
};
