import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import type { AstroCookies } from 'astro';
import { getDb } from '../db/database';

export const SESSION_COOKIE_NAME = 'tirendaz_admin_sid';
const SESSION_TTL_HOURS = 24;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function sha256(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

export interface AdminUser {
  id: number;
  username: string;
  email: string;
}

export function getAuthenticatedAdmin(cookies: AstroCookies): AdminUser | null {
  const token = cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token || token.length < 32) return null;

  const db = getDb();
  const tokenHash = sha256(token);
  const row = db.prepare(`
    SELECT u.id, u.username, u.email, s.expires_at
    FROM admin_sessions s
    JOIN admin_users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > datetime('now')
    LIMIT 1
  `).get(tokenHash) as (AdminUser & { expires_at: string }) | undefined;

  if (!row) return null;
  return { id: row.id, username: row.username, email: row.email };
}

export function createAdminSession(
  userId: number,
  cookies: AstroCookies,
  ip: string,
  userAgent: string
): void {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000)
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);

  const ipHash = sha256(ip + (process.env.SESSION_SECRET || 'dev-secret'));

  db.prepare(`
    INSERT INTO admin_sessions (user_id, token_hash, expires_at, ip_hash, user_agent)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, tokenHash, expiresAt, ipHash, userAgent.slice(0, 200));

  cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_HOURS * 3600,
  });
}

export function destroyAdminSession(cookies: AstroCookies): void {
  const token = cookies.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const db = getDb();
    db.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?`).run(sha256(token));
  }
  cookies.delete(SESSION_COOKIE_NAME, { path: '/' });
}

export function attemptAdminLogin(
  username: string,
  password: string
): { ok: true; user: AdminUser } | { ok: false; error: string } {
  const db = getDb();
  const user = db.prepare(`
    SELECT id, username, email, password_hash, failed_attempts, locked_until
    FROM admin_users
    WHERE username = ? OR email = ?
    LIMIT 1
  `).get(username.trim(), username.trim()) as any;

  if (!user) {
    // Timing mitigation dummy hash
    crypto.scryptSync(password, 'dummy-salt-tirendaz', 64);
    return { ok: false, error: 'Kullanıcı adı veya şifre hatalı.' };
  }

  if (user.locked_until && new Date(user.locked_until + 'Z').getTime() > Date.now()) {
    return { ok: false, error: 'Çok fazla hatalı deneme. Lütfen 15 dakika sonra tekrar deneyin.' };
  }

  const valid = verifyPassword(password, user.password_hash);
  if (!valid) {
    const attempts = (user.failed_attempts || 0) + 1;
    let lockedUntil: string | null = null;
    if (attempts >= MAX_FAILED_ATTEMPTS) {
      lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000)
        .toISOString()
        .replace('T', ' ')
        .slice(0, 19);
    }
    db.prepare(`UPDATE admin_users SET failed_attempts = ?, locked_until = ? WHERE id = ?`)
      .run(attempts, lockedUntil, user.id);
    return { ok: false, error: 'Kullanıcı adı veya şifre hatalı.' };
  }

  db.prepare(`UPDATE admin_users SET failed_attempts = 0, locked_until = NULL WHERE id = ?`)
    .run(user.id);

  return { ok: true, user: { id: user.id, username: user.username, email: user.email } };
}

export async function requestPasswordReset(email: string, origin: string): Promise<void> {
  const db = getDb();
  const user = db.prepare(`SELECT id, email, username FROM admin_users WHERE email = ? LIMIT 1`)
    .get(email.trim().toLowerCase()) as { id: number; email: string; username: string } | undefined;

  if (!user) return; // Anti-enumeration: caller always shows same success message

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000)
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);

  db.prepare(`
    INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
    VALUES (?, ?, ?)
  `).run(user.id, tokenHash, expiresAt);

  const resetUrl = `${origin}/yonetim/sifre-sifirla?token=${rawToken}`;

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || 'Tirendaz <no-reply@tirendaz.com>',
      to: user.email,
      subject: 'Tirendâz Yönetim Paneli — Şifre Sıfırlama',
      text: `Merhaba ${user.username},\n\nŞifrenizi yenilemek için aşağıdaki bağlantıya tıklayın (30 dakika geçerlidir):\n${resetUrl}\n\nBu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz.`,
    });
  } else {
    // Dev mode fallback (only logged to server console, never exposed in HTTP response)
    console.log(`[DEV PASSWORD RESET] ${user.email} -> ${resetUrl}`);
  }
}

export function completePasswordReset(
  rawToken: string,
  newPassword: string
): { ok: true } | { ok: false; error: string } {
  if (!rawToken || rawToken.length < 32) {
    return { ok: false, error: 'Geçersiz veya süresi dolmuş sıfırlama bağlantısı.' };
  }
  if (newPassword.length < 10) {
    return { ok: false, error: 'Yeni şifre en az 10 karakter olmalıdır.' };
  }

  const db = getDb();
  const tokenHash = sha256(rawToken);
  const row = db.prepare(`
    SELECT id, user_id FROM password_reset_tokens
    WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now')
    LIMIT 1
  `).get(tokenHash) as { id: number; user_id: number } | undefined;

  if (!row) {
    return { ok: false, error: 'Geçersiz veya süresi dolmuş sıfırlama bağlantısı.' };
  }

  const newHash = hashPassword(newPassword);
  db.prepare(`UPDATE admin_users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?`)
    .run(newHash, row.user_id);
  db.prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?`).run(row.id);
  // Invalidate all active sessions for security
  db.prepare(`DELETE FROM admin_sessions WHERE user_id = ?`).run(row.user_id);

  logAudit(row.user_id, 'password_reset', 'admin_user', String(row.user_id), 'Şifre yenilendi ve tüm oturumlar kapatıldı');
  return { ok: true };
}

export function logAudit(
  adminUserId: number | null,
  action: string,
  targetType = '',
  targetId = '',
  details = ''
): void {
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO audit_logs (admin_user_id, action, target_type, target_id, details)
      VALUES (?, ?, ?, ?, ?)
    `).run(adminUserId, action, targetType, targetId, details);
  } catch {}
}
