import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DB_PATH = process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'tirendaz.sqlite');
const TR_XML = path.resolve(process.cwd(), 'tirendaz.wordpress.2026-12-17.xml');
const EN_XML = path.resolve(process.cwd(), 'tirendaz.wordpress.2026-12-17-en.xml');

function decodeEntities(str) {
  return (str || '')
    .replace(/&#8217;|&#8216;|&rsquo;|&lsquo;/g, '’')
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '”')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&#038;|&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function slugify(text, fallbackId) {
  const s = decodeEntities(text)
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 85);
  return s || `yazi-${fallbackId}`;
}

const BAD_IMG_RE = /(smiley|icon|logo_small|rss\.png|facebook|twitter|feedburner|statcounter|gravatar|wp-includes|pixel|spacer|button|badge|banner_ad|flag|pdf\.png|youtube_icon|blank\.gif)/i;

function isValidContentImage(url) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (BAD_IMG_RE.test(url)) return false;
  // Must look like an image or Flickr photo
  if (!/(\.(?:jpg|jpeg|png|webp|gif)(?:\?.*)?$|static\.?flickr\.com)/i.test(url)) return false;
  return true;
}

function normalizeImageUrl(url) {
  let u = (url || '').trim();
  u = u.replace(/^http:\/\/([^/]*static\.?flickr\.com)/i, 'https://$1');
  u = u.replace(/^http:\/\/www\.tirendaz\.com/i, 'https://www.tirendaz.com');
  // Upgrade tiny Flickr square/thumb (_s, _t, _q) to crisp medium/large (_z) while keeping exact same photo!
  if (/static\.?flickr\.com/i.test(u)) {
    u = u.replace(/_[stq](\.(?:jpg|png))$/i, '_z$1');
  }
  return u;
}

function htmlToCleanMarkdown(html) {
  let s = html || '';
  s = s.replace(/http:\/\/([^"'\s>]*static\.?flickr\.com)/gi, 'https://$1');
  s = s.replace(/http:\/\/www\.tirendaz\.com/gi, 'https://www.tirendaz.com');

  s = s.replace(/\[caption[^\]]*\]([\s\S]*?)\[\/caption\]/gi, '$1');
  s = s.replace(/\[(?:flickr-gallery|gallery|contact-form)[^\]]*\]/gi, '');

  // Preserve YouTube/Vimeo embeds as clickable links
  s = s.replace(/<iframe[^>]*src=["']([^"']+)["'][^>]*>[\s\S]*?<\/iframe>/gi, '\n\n[Videoyu İzle]($1)\n\n');
  s = s.replace(/<embed[^>]*src=["']([^"']+)["'][^>]*\/?>/gi, '\n\n[Videoyu İzle]($1)\n\n');

  // Convert images while filtering bad icons/pixels
  s = s.replace(/<a[^>]*href=["']([^"']+)["'][^>]*>\s*<img[^>]*src=["']([^"']+)["'][^>]*?(?:alt=["']([^"']*)["'])?[^>]*\/?>\s*<\/a>/gi, (_, _href, src, alt) => {
    const cleanUrl = normalizeImageUrl(src);
    if (!isValidContentImage(cleanUrl)) return '';
    const cleanAlt = decodeEntities(alt || '').trim();
    return `\n\n![${cleanAlt}](${cleanUrl})\n\n`;
  });
  s = s.replace(/<img[^>]*src=["']([^"']+)["'][^>]*?(?:alt=["']([^"']*)["'])?[^>]*\/?>/gi, (_, src, alt) => {
    const cleanUrl = normalizeImageUrl(src);
    if (!isValidContentImage(cleanUrl)) return '';
    const cleanAlt = decodeEntities(alt || '').trim();
    return `\n\n![${cleanAlt}](${cleanUrl})\n\n`;
  });

  s = s.replace(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => {
    const text = decodeEntities(inner.replace(/<[^>]+>/g, '')).trim();
    if (!text) return '';
    const hashes = '#'.repeat(Math.min(4, Math.max(2, Number(lvl))));
    return `\n\n${hashes} ${text}\n\n`;
  });

  s = s.replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => {
    const text = decodeEntities(inner.replace(/<[^>]+>/g, '')).trim();
    if (!text) return '';
    return `[${text}](${href})`;
  });

  s = s.replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_, inner) => `**${inner.replace(/<[^>]+>/g, '').trim()}**`);
  s = s.replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_, inner) => `*${inner.replace(/<[^>]+>/g, '').trim()}*`);
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `\n- ${inner.replace(/<[^>]+>/g, '').trim()}`);
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => `\n\n> ${inner.replace(/<[^>]+>/g, '').trim()}\n\n`);
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(?:p|div|ul|ol|tr)>/gi, '\n\n');

  s = s.replace(/<[^>]+>/g, '');
  s = decodeEntities(s);
  s = s.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return s;
}

function extractPullQuotes(contentMd, title) {
  const cleaned = (contentMd || '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,4}\s+.*$/gm, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[*_`>#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => {
      if (s.length < 70 || s.length > 200) return false;
      if (s.toLowerCase() === (title || '').toLowerCase()) return false;
      if (/^(fotoğraf|resim|şekil|video|kaynak|link|http)/i.test(s)) return false;
      return true;
    });

  if (sentences.length === 0) return [];
  if (sentences.length === 1) return [sentences[0]];
  const first = sentences[Math.min(1, Math.floor(sentences.length * 0.25))];
  const second = sentences[Math.min(sentences.length - 1, Math.floor(sentences.length * 0.65))];
  return second && second !== first ? [first, second] : [first];
}

function parseWxr(filePath, lang) {
  const xml = fs.readFileSync(filePath, 'utf8');
  const rawItems = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  const get = (block, tag) => {
    const r = new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, 'i').exec(block);
    return r ? r[1].trim() : '';
  };

  const allNodes = new Map();
  const parsed = [];

  for (const b of rawItems) {
    const id = Number(get(b, 'wp:post_id'));
    const parentId = Number(get(b, 'wp:post_parent') || 0);
    const type = get(b, 'wp:post_type');
    const status = get(b, 'wp:status');
    const title = decodeEntities(get(b, 'title')).trim();
    const creator = get(b, 'dc:creator');
    const postDate = (get(b, 'wp:post_date') || '').slice(0, 10);
    const contentHtml = get(b, 'content:encoded');

    allNodes.set(id, { id, parentId, title, type, status });
    if (type !== 'page' || status !== 'publish') continue;
    parsed.push({ id, parentId, title, creator, postDate, contentHtml, lang });
  }

  function resolveTopCategory(item) {
    let cur = item;
    const visited = new Set([cur.id]);
    let topTitle = cur.title;
    while (cur.parentId && allNodes.has(cur.parentId) && !visited.has(cur.parentId)) {
      visited.add(cur.parentId);
      cur = allNodes.get(cur.parentId);
      topTitle = cur.title;
    }
    return topTitle || (lang === 'tr' ? 'Makaleler' : 'Articles');
  }

  // Only skip the single WordPress front-page placeholder ("Giriş" / "Home") so ALL 351 TR & ALL 114 EN pages are imported!
  const ONLY_SKIP_HOME = new Set(['giriş', 'home']);

  const records = [];
  for (const item of parsed) {
    if (!item.title) continue;
    if (ONLY_SKIP_HOME.has(item.title.toLowerCase()) && item.parentId === 0) continue;

    let md = htmlToCleanMarkdown(item.contentHtml);
    if (!md) {
      md = lang === 'tr'
        ? `*Bu arşiv bölümü (${item.title}) alt sayfalar ve galeri içeriklerinden oluşmaktadır.*`
        : `*This archive section (${item.title}) groups related sub-pages and gallery items.*`;
    }

    // Strict per-article images ONLY (zero cross-article leakage!)
    const imgUrls = [...md.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)]+)\)/g)]
      .map((m) => normalizeImageUrl(m[1]))
      .filter(isValidContentImage);
    const uniqueImgs = [...new Set(imgUrls)];
    const coverImage = uniqueImgs[0] || '';

    const quotes = extractPullQuotes(md, item.title);
    const marginItems = [];
    if (quotes[0]) {
      marginItems.push({ side: 'left', type: 'quote', text: quotes[0], source: resolveTopCategory(item) });
    }
    if (uniqueImgs[2]) {
      marginItems.push({ side: 'left', type: 'photo', imageUrl: uniqueImgs[2], caption: `${item.title}` });
    }
    if (uniqueImgs[1]) {
      marginItems.push({ side: 'right', type: 'photo', imageUrl: uniqueImgs[1], caption: `${item.title}` });
    }
    if (quotes[1]) {
      marginItems.push({ side: 'right', type: 'quote', text: quotes[1], source: item.title.slice(0, 48) });
    } else if (!uniqueImgs[1] && quotes[0] && marginItems.length === 1) {
      marginItems[0].side = 'right';
    }

    const plain = md
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[#>*_`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    const subtitle = plain.slice(0, 195) + (plain.length > 195 ? '…' : '');
    const words = plain.split(/\s+/).filter(Boolean).length;
    const readingTimeMin = Math.max(1, Math.round(words / 195));
    const category = resolveTopCategory(item);
    const flickrIds = [...new Set([...(item.contentHtml || '').matchAll(/flickr\.com\/\d+\/(\d+)_/g)].map((m) => m[1]))];

    records.push({
      lang,
      legacyId: item.id,
      title: item.title,
      slug: slugify(item.title, item.id),
      subtitle,
      tldr: plain.length > 80 ? plain.slice(0, 260) + (plain.length > 260 ? '…' : '') : '',
      contentMd: md,
      marginItemsJson: JSON.stringify(marginItems),
      coverImage,
      category,
      publishedAt: /^\d{4}-\d{2}-\d{2}$/.test(item.postDate) ? item.postDate : '2012-01-01',
      readingTimeMin,
      creator: item.creator,
      flickrIds,
    });
  }

  return records;
}

const trRecords = parseWxr(TR_XML, 'tr');
const enRecords = parseWxr(EN_XML, 'en');

const flickrToGroup = new Map();
for (const r of trRecords) {
  r.groupId = `wp-tr-${r.legacyId}`;
  for (const fid of r.flickrIds) {
    if (!flickrToGroup.has(fid)) flickrToGroup.set(fid, r.groupId);
  }
}

let linkedPairs = 0;
for (const r of enRecords) {
  let matchedGroup = null;
  for (const fid of r.flickrIds) {
    if (flickrToGroup.has(fid)) {
      matchedGroup = flickrToGroup.get(fid);
      break;
    }
  }
  if (matchedGroup) {
    r.groupId = matchedGroup;
    linkedPairs++;
  } else {
    r.groupId = `wp-en-${r.legacyId}`;
  }
}

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

const murat = db.prepare(`SELECT id FROM authors WHERE slug = 'dr-murat-ozveri'`).get();

// Ensure all real WordPress authors exist with their authentic names & emails from WXR XML
const REAL_AUTHORS = [
  {
    slug: 'dr-murat-ozveri',
    name: 'Dr. Murat Özveri',
    email: 'kemankesim@yahoo.com',
    affiliation: 'Tirendâz Geleneksel Türk Okçuluğu, İstanbul',
    bio_tr: 'Tirendâz Geleneksel Türk Okçuluğu kurucusu ve yöneticisi. 2004 yılından bu yana geleneksel Türk okçuluğu alanında araştırmalar, makaleler ve saha çalışmaları yürütmektedir.',
    bio_en: 'Founder and leader of Tirendâz Traditional Turkish Archery. Conducting research, writing articles, and field studies since 2004.',
  },
  {
    slug: 'adnan-akgun',
    name: 'Adnan Akgün',
    email: 'adnan.akgun@yahoo.com',
    affiliation: 'Tirendâz Geleneksel Türk Okçuluğu, İstanbul',
    bio_tr: 'Tirendâz Geleneksel Türk Okçuluğu yazarı ve editörü.',
    bio_en: 'Author and editor at Tirendâz Traditional Turkish Archery.',
  },
  {
    slug: 'emre-metilli',
    name: 'Emre Metilli',
    email: 'emremetilli@gmail.com',
    affiliation: 'Tirendâz Geleneksel Türk Okçuluğu, İstanbul',
    bio_tr: 'Tirendâz Geleneksel Türk Okçuluğu yazarı ve araştırmacısı.',
    bio_en: 'Author and researcher at Tirendâz Traditional Turkish Archery.',
  },
  {
    slug: 'irem-deniz',
    name: 'İrem Deniz',
    email: 'iremm.dennn@gmail.com',
    affiliation: 'Tirendâz Geleneksel Türk Okçuluğu, İstanbul',
    bio_tr: 'Tirendâz Geleneksel Türk Okçuluğu yazarı.',
    bio_en: 'Author at Tirendâz Traditional Turkish Archery.',
  },
  {
    slug: 'unsal-uslubas',
    name: 'Ünsal Uslubaş',
    email: 'unsal.uslubas@usus.com.tr',
    affiliation: 'Tirendâz Geleneksel Türk Okçuluğu, İstanbul',
    bio_tr: 'Tirendâz Geleneksel Türk Okçuluğu yazarı.',
    bio_en: 'Author at Tirendâz Traditional Turkish Archery.',
  },
];

const upsertAuth = db.prepare(`
  INSERT INTO authors (slug, name, email, affiliation, bio_tr, bio_en)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(slug) DO UPDATE SET name=excluded.name, email=excluded.email, affiliation=excluded.affiliation
`);

for (const a of REAL_AUTHORS) {
  upsertAuth.run(a.slug, a.name, a.email, a.affiliation, a.bio_tr, a.bio_en);
}

const getAuthId = (slug) => db.prepare(`SELECT id FROM authors WHERE slug = ?`).get(slug)?.id || null;
const CREATOR_TO_AUTHOR_ID = {
  Murat: getAuthId('dr-murat-ozveri'),
  admin: getAuthId('adnan-akgun'),
  temren: getAuthId('adnan-akgun'),
  emretirendaz: getAuthId('emre-metilli'),
  iremdeniz: getAuthId('irem-deniz'),
  unsalu: getAuthId('unsal-uslubas'),
};
const fallbackAuthorId = getAuthId('dr-murat-ozveri');

db.exec(`DELETE FROM articles;`);
db.exec(`INSERT INTO articles_fts(articles_fts) VALUES('rebuild');`);

const insertStmt = db.prepare(`
  INSERT INTO articles (
    group_id, lang, slug, legacy_id, title, subtitle, tldr, content_md,
    margin_items_json, cover_image, cover_caption, category, tags_json,
    author_id, focus_keyword, meta_title, meta_description, status,
    published_at, reading_time_min, pdf_size_kb
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, 0)
`);

const usedSlugs = new Set();
let importedTr = 0;
let importedEn = 0;
let withOwnImage = 0;

db.exec('BEGIN TRANSACTION');
try {
  for (const rec of [...trRecords, ...enRecords]) {
    let finalSlug = rec.slug;
    const key = `${rec.lang}:${finalSlug}`;
    if (usedSlugs.has(key)) {
      finalSlug = `${rec.slug}-${rec.legacyId}`;
    }
    usedSlugs.add(`${rec.lang}:${finalSlug}`);

    const authorId = CREATOR_TO_AUTHOR_ID[rec.creator] || fallbackAuthorId;
    if (rec.coverImage) withOwnImage++;

    insertStmt.run(
      rec.groupId,
      rec.lang,
      finalSlug,
      rec.legacyId,
      rec.title,
      rec.subtitle,
      rec.tldr,
      rec.contentMd,
      rec.marginItemsJson,
      rec.coverImage,
      rec.coverImage ? rec.title : '',
      rec.category,
      JSON.stringify([rec.category.toLowerCase()]),
      authorId,
      '',
      `${rec.title.slice(0, 52)} | Tirendâz`,
      rec.subtitle.slice(0, 155),
      rec.publishedAt,
      rec.readingTimeMin
    );

    if (rec.lang === 'tr') importedTr++;
    else importedEn++;
  }
  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
}

db.exec(`INSERT INTO articles_fts(articles_fts) VALUES('rebuild');`);

console.log(JSON.stringify({
  importedTr,
  importedEn,
  totalImported: importedTr + importedEn,
  articlesWithVerifiedOwnCoverImage: withOwnImage,
  autoLinkedTrEnPairs: linkedPairs,
}, null, 2));
