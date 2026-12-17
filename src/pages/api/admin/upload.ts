import type { APIRoute } from 'astro';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getAuthenticatedAdmin, logAudit } from '../../../lib/auth';

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

function detectImageExt(buf: Buffer): string | null {
  // Magic-byte verification (never trust file extension or MIME header alone!)
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) return 'webp';
  return null;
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
    return new Response(JSON.stringify({ error: 'Dosya bulunamadı' }), { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return new Response(JSON.stringify({ error: 'Dosya boyutu en fazla 5 MB olabilir' }), { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const ext = detectImageExt(buf);
  if (!ext) {
    return new Response(JSON.stringify({ error: 'Yalnızca geçerli JPG, PNG veya WebP görseller yüklenebilir' }), { status: 400 });
  }

  const uploadDir = path.resolve(process.cwd(), 'public', 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });

  const safeName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
  const fullPath = path.join(uploadDir, safeName);
  fs.writeFileSync(fullPath, buf);

  const publicUrl = `/uploads/${safeName}`;
  logAudit(admin.id, 'upload_image', 'media', safeName, `${buf.length} bytes`);

  return new Response(JSON.stringify({ ok: true, url: publicUrl }), {
    status: 201,
    headers: { 'Content-Type': 'application/json' },
  });
};
