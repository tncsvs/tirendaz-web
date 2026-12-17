import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

const DB_PATH = path.resolve(process.cwd(), 'data', 'tirendaz.sqlite');
const db = new DatabaseSync(DB_PATH);

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
    .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');
}

// Known real Tirendaz & guest authors (matched case-insensitively inside the opening/closing byline of each article)
const KNOWN_AUTHORS = [
  { name: 'Dr. Murat Özveri', patterns: [/murat\s+[öo]zveri/i], email: 'kemankesim@yahoo.com' },
  { name: 'Furkan Fidan', patterns: [/furkan\s+f[iİı]dan/i], email: '' },
  { name: 'Kerem Ağacıkoğlu', patterns: [/kerem\s+a[ğg]ac[ıi]ko[ğg]lu/i], email: '' },
  { name: 'Onur Gülfırat', patterns: [/onur\s+g[üu]lf[ıi]rat/i], email: '' },
  { name: 'Hakan Kasapoğlu', patterns: [/hakan\s+kasapo[ğg]lu/i], email: '' },
  { name: 'Ersin Eser', patterns: [/ersin\s+eser/i], email: '' },
  { name: 'A. Ozan Uluğ', patterns: [/ozan\s+ulu[ğg]/i], email: '' },
  { name: 'Ersen Birgül', patterns: [/ersen\s+birg[üu]l/i], email: '' },
  { name: 'Dr. Tanyeri Uslu', patterns: [/tanyeri\s+uslu/i], email: '' },
  { name: 'Attila Kiss', patterns: [/attila\s+kiss/i], email: '' },
  { name: 'Emre Metilli', patterns: [/emre\s+metilli/i], email: 'emremetilli@gmail.com' },
  { name: 'Adnan Akgün', patterns: [/adnan\s+akg[üu]n/i], email: 'adnan.akgun@yahoo.com' },
  { name: 'İrem Deniz', patterns: [/[iİ]rem\s+deniz/i], email: 'iremm.dennn@gmail.com' },
  { name: 'Ünsal Uslubaş', patterns: [/[üu]nsal\s+usluba[şs]/i], email: 'unsal.uslubas@usus.com.tr' },
  { name: 'Bülent Şimşek', patterns: [/b[üu]lent\s+[şs]im[şs]ek/i], email: '' },
  { name: 'Gökmen Altınkulp', patterns: [/g[öo]kmen\s+alt[ıi]nkulp/i], email: '' },
  { name: 'Erhan Şahin', patterns: [/erhan\s+[şs]ahin/i], email: '' },
  { name: 'Cem Dönmez', patterns: [/cem\s+d[öo]nmez/i], email: '' },
  { name: 'Selim Çakmak', patterns: [/selim\s+[çc]akmak/i], email: '' },
  { name: 'Serkan Çakmak', patterns: [/serkan\s+[çc]akmak/i], email: '' },
  { name: 'Yasin Yılmazer', patterns: [/yasin\s+y[ıi]lmazer/i], email: '' },
  { name: 'Kaan Yılmazer', patterns: [/kaan\s+y[ıi]lmazer/i], email: '' },
  { name: 'Mehmet Altay', patterns: [/mehmet\s+altay/i], email: '' },
  { name: 'Adam Karpowicz', patterns: [/adam\s+karpowicz/i], email: '' },
  { name: 'Lukas Novotny', patterns: [/lukas\s+novotny/i], email: '' },
  { name: 'Akın Öğretici', patterns: [/ak[ıi]n\s+[öo][ğg]retici/i], email: '' },
  { name: 'Ahmet Yağmur Emiroğlu', patterns: [/ahmet\s+ya[ğg]mur\s+emiro[ğg]lu/i], email: '' },
  { name: 'Emir Yener', patterns: [/emir\s+yener/i], email: '' },
  { name: 'Tunç Beyhan', patterns: [/tun[çc][\s\u00a0]+beyhan/i], email: '' },
  { name: 'Gürcan Baysak', patterns: [/g[üu]rcan\s+baysak/i], email: '' },
  { name: 'Fulya Aslan', patterns: [/fulya\s+aslan/i], email: '' },
  { name: 'Ali Can Batmaz', patterns: [/ali\s+can\s+batmaz/i], email: '' },
  { name: 'Hasan Başmısırlı', patterns: [/hasan\s+ba[şs]m[ıi]s[ıi]rl[ıi]/i], email: '' },
];

const upsertAuthor = db.prepare(`
  INSERT INTO authors (slug, name, email, affiliation, bio_tr, bio_en)
  VALUES (?, ?, ?, 'Tirendâz Geleneksel Türk Okçuluğu', ?, ?)
  ON CONFLICT(slug) DO UPDATE SET name=excluded.name
`);

function ensureAuthor(name, email = '') {
  const slug = slugify(name);
  upsertAuthor.run(
    slug,
    name,
    email,
    `${name} — Tirendâz Geleneksel Türk Okçuluğu yazarı.`,
    `${name} — Author at Tirendâz Traditional Turkish Archery.`
  );
  return db.prepare(`SELECT id FROM authors WHERE slug = ?`).get(slug).id;
}

const defaultGroupId = ensureAuthor('Tirendâz', 'iletisim@tirendaz.com');

// Detect real author from the opening 10 lines or closing 4 lines of the article text
function detectRealAuthor(contentMd) {
  const lines = (contentMd || '')
    .split(/\n+/)
    .map((l) => l.replace(/[*_`#>]/g, '').trim())
    .filter((l) => l && !l.startsWith('!['));

  const headText = lines.slice(0, 10).join('\n');
  const tailText = lines.slice(-4).join('\n');
  const searchArea = `${headText}\n${tailText}`;

  for (const ka of KNOWN_AUTHORS) {
    if (ka.patterns.some((re) => re.test(searchArea))) {
      return { name: ka.name, email: ka.email };
    }
  }

  // Fallback: check explicit "Yazan: Ad Soyad" or "Author: Ad Soyad" on same line only ([ \t]+, never newline!)
  const explicit = searchArea.match(/(?:Yazan|Yazar|Author|By)[ \t]*:[ \t]*([A-ZÇĞİÖŞÜ][a-zçğıöşü]+(?:[ \t]+[A-ZÇĞİÖŞÜ][a-zçğıöşü]+){1,2})/);
  if (explicit) {
    return { name: explicit[1].trim(), email: '' };
  }

  return null;
}

const articles = db.prepare(`SELECT id, title, category, content_md FROM articles`).all();
const updateArt = db.prepare(`UPDATE articles SET author_id = ? WHERE id = ?`);

db.exec('BEGIN TRANSACTION');
try {
  for (const art of articles) {
    const detected = detectRealAuthor(art.content_md);
    if (detected) {
      const authId = ensureAuthor(detected.name, detected.email);
      updateArt.run(authId, art.id);
    } else {
      updateArt.run(defaultGroupId, art.id);
    }
  }
  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  throw e;
}

// Clean up any 0-article leftover or newline-corrupted author rows
db.exec(`DELETE FROM authors WHERE id NOT IN (SELECT DISTINCT author_id FROM articles WHERE author_id IS NOT NULL)`);

const summary = db.prepare(`
  SELECT au.name, COUNT(a.id) AS cnt
  FROM authors au
  LEFT JOIN articles a ON a.author_id = au.id
  GROUP BY au.id
  HAVING cnt > 0
  ORDER BY cnt DESC
`).all();

console.log(JSON.stringify(summary, null, 2));
