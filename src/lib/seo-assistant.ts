import { getDb, normalizeTurkishForFts } from '../db/database';
import type { Lang } from '../i18n/translations';

export interface SeoIssue {
  level: 'ok' | 'warn' | 'error' | 'info';
  category: string;
  message: string;
  replaceFrom?: string;
  replaceTo?: string;
}

export interface SeoAnalysisResult {
  score: number;
  wordCount: number;
  readingTimeMin: number;
  issues: SeoIssue[];
  internalLinks: Array<{ title: string; slug: string; lang: string }>;
}

/**
 * 100% Rule-Based, Zero-LLM Live SEO & GEO Assistant
 */
export function analyzeArticleSeo(input: {
  articleId?: number;
  lang: Lang;
  title: string;
  slug: string;
  subtitle: string;
  tldr: string;
  contentMd: string;
  focusKeyword: string;
  metaTitle: string;
  metaDescription: string;
}): SeoAnalysisResult {
  const issues: SeoIssue[] = [];
  let score = 100;

  const plainText = (input.contentMd || '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = plainText ? plainText.split(' ') : [];
  const wordCount = words.length;
  const wpm = input.lang === 'tr' || input.lang === 'hu' ? 185 : 210;
  const readingTimeMin = Math.max(1, Math.round(wordCount / wpm));

  const kw = (input.focusKeyword || '').trim().toLowerCase();
  const titleLower = (input.title || '').toLowerCase();
  const bodyLower = plainText.toLowerCase();
  const firstPara = plainText.slice(0, 350).toLowerCase();

  // 1. Focus keyword checks
  if (!kw) {
    score -= 18;
    issues.push({
      level: 'warn',
      category: 'Odak Anahtar Kelime',
      message: 'Odak anahtar kelime girilmemiş. Makalenin hedefleyeceği ana terimi belirleyin (ör. "zihgîr kullanımı").',
    });
  } else {
    if (titleLower.includes(kw)) {
      issues.push({ level: 'ok', category: 'Başlık', message: `Odak kelime ("${input.focusKeyword}") başlıkta geçiyor.` });
    } else {
      score -= 12;
      issues.push({
        level: 'warn',
        category: 'Başlık',
        message: `Odak kelime ("${input.focusKeyword}") başlıkta bulunamadı. Başlığa doğal biçimde eklemeniz önerilir.`,
      });
    }

    if (!firstPara.includes(kw)) {
      score -= 8;
      issues.push({
        level: 'warn',
        category: 'Giriş',
        message: `Odak kelime ilk paragrafta geçmiyor. Okuyucu ve arama motorları için girişte kullanın.`,
      });
    }

    const kwMatches = bodyLower.split(kw).length - 1;
    const density = wordCount > 0 ? (kwMatches / wordCount) * 100 : 0;
    if (kwMatches === 0) {
      score -= 10;
      issues.push({ level: 'error', category: 'Yoğunluk', message: `Odak kelime gövde metninde hiç geçmiyor.` });
    } else if (density > 3.2) {
      score -= 8;
      issues.push({
        level: 'warn',
        category: 'Aşırı Tekrar',
        message: `Odak kelime yoğunluğu yüksek (%${density.toFixed(1)}). Bazı tekrarları eş anlamlı terimlerle değiştirin.`,
      });
    } else {
      issues.push({ level: 'ok', category: 'Yoğunluk', message: `Odak kelime yoğunluğu dengeli (${kwMatches} kez, %${density.toFixed(1)}).` });
    }

    // Cannibalization check in SQLite
    const db = getDb();
    const dup = db.prepare(`
      SELECT id, title FROM articles
      WHERE lang = ? AND lower(focus_keyword) = ? AND status = 'published' AND id != ?
      LIMIT 1
    `).get(input.lang, kw, input.articleId || -1) as { id: number; title: string } | undefined;

    if (dup) {
      score -= 10;
      issues.push({
        level: 'warn',
        category: 'Kanibalizasyon',
        message: `Bu anahtar kelimeyi daha önce "${dup.title}" makalesinde hedeflediniz. Farklı bir uzun kuyruk anahtar kelime seçin.`,
      });
    }
  }

  // 2. Domain Glossary "Bunu Şununla Değiştir" Suggestions (from SQLite glossary_terms)
  const db = getDb();
  const glossaryRows = db.prepare(`
    SELECT term, preferred_seo_term, replace_from_json
    FROM glossary_terms
    WHERE lang = ? AND preferred_seo_term != ''
  `).all(input.lang) as Array<{ term: string; preferred_seo_term: string; replace_from_json: string }>;

  for (const row of glossaryRows) {
    let aliases: string[] = [];
    try {
      aliases = JSON.parse(row.replace_from_json || '[]');
    } catch {}
    for (const alias of aliases) {
      if (!alias || alias.length < 3) continue;
      const re = new RegExp(`(?<![\\p{L}])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'giu');
      const matches = (input.title + ' ' + plainText).match(re);
      if (matches && matches.length > 0) {
        score -= 5;
        issues.push({
          level: 'warn',
          category: 'Kelime Değiştirme Önerisi',
          message: `"${alias}" (${matches.length} kez) → "${row.preferred_seo_term}" ile değiştirmeniz önerilir (okçuluk terminolojisi ve yüksek arama hacmi).`,
          replaceFrom: alias,
          replaceTo: row.preferred_seo_term,
        });
      }
    }
  }

  // 3. Technical SEO checks (Meta Title, Meta Description, Headings, Images)
  const effMetaTitle = input.metaTitle || input.title || '';
  if (effMetaTitle.length < 30 || effMetaTitle.length > 65) {
    score -= 6;
    issues.push({
      level: 'warn',
      category: 'Meta Başlık',
      message: `Meta başlık uzunluğu ${effMetaTitle.length} karakter (ideal: 35–60 karakter).`,
    });
  } else {
    issues.push({ level: 'ok', category: 'Meta Başlık', message: `Meta başlık uzunluğu ideal (${effMetaTitle.length} karakter).` });
  }

  const effMetaDesc = input.metaDescription || input.subtitle || '';
  if (effMetaDesc.length < 70 || effMetaDesc.length > 165) {
    score -= 6;
    issues.push({
      level: 'warn',
      category: 'Meta Açıklama',
      message: `Meta açıklama ${effMetaDesc.length} karakter (ideal: 110–155 karakter).`,
    });
  } else {
    issues.push({ level: 'ok', category: 'Meta Açıklama', message: `Meta açıklama ideal uzunlukta (${effMetaDesc.length} karakter).` });
  }

  if (!/^##\s+/m.test(input.contentMd || '')) {
    score -= 8;
    issues.push({
      level: 'warn',
      category: 'Alt Başlıklar',
      message: 'İçerikte H2 (##) alt başlık bulunamadı. Okunabilirlik ve içindekiler tablosu için alt başlık ekleyin.',
    });
  }

  if (/!\[\s*\]\(/.test(input.contentMd || '')) {
    score -= 6;
    issues.push({
      level: 'warn',
      category: 'Görsel Alt Metni',
      message: 'Açıklaması (alt text) boş bırakılmış görsel tespit edildi. Erişilebilirlik ve Görsel SEO için alt metin yazın.',
    });
  }

  // 4. GEO Readiness Check
  if (!input.tldr || input.tldr.trim().length < 40) {
    score -= 7;
    issues.push({
      level: 'info',
      category: 'GEO (Yapay Zekâ Aramaları)',
      message: 'Makale başına 2 cümlelik net bir "Kısa Özet (TL;DR)" eklemek AI Overviews ve Perplexity alıntı şansını artırır.',
    });
  } else {
    issues.push({ level: 'ok', category: 'GEO', message: 'Kısa Özet (TL;DR) mevcut ve yapay zekâ aramalarına uygun.' });
  }

  // 5. Internal Linking Suggestions via SQLite FTS5
  let internalLinks: Array<{ title: string; slug: string; lang: string }> = [];
  const seedQuery = normalizeTurkishForFts(input.focusKeyword || input.title || '');
  if (seedQuery) {
    const terms = seedQuery
      .split(' ')
      .filter((w) => w.length >= 4)
      .slice(0, 4);
    if (terms.length > 0) {
      try {
        const expr = terms.map((w) => `"${w}"*`).join(' OR ');
        internalLinks = db.prepare(`
          SELECT a.title, a.slug, a.lang
          FROM articles_fts f
          JOIN articles a ON a.id = f.rowid
          WHERE articles_fts MATCH ? AND a.lang = ? AND a.status = 'published' AND a.id != ?
          ORDER BY bm25(articles_fts)
          LIMIT 4
        `).all(expr, input.lang, input.articleId || -1) as Array<{ title: string; slug: string; lang: string }>;
      } catch {}
    }
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    wordCount,
    readingTimeMin,
    issues,
    internalLinks,
  };
}
