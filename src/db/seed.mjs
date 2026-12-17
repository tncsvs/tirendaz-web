import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DB_PATH = process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'tirendaz.sqlite');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

// Create schema if running seed standalone
db.exec(`
  CREATE TABLE IF NOT EXISTS authors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    email TEXT,
    affiliation TEXT,
    bio_tr TEXT DEFAULT '',
    bio_en TEXT DEFAULT '',
    bio_hu TEXT DEFAULT '',
    bio_pl TEXT DEFAULT '',
    avatar_url TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS articles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id TEXT NOT NULL,
    lang TEXT NOT NULL CHECK(lang IN ('tr', 'en', 'hu', 'pl')),
    slug TEXT NOT NULL,
    legacy_id INTEGER,
    title TEXT NOT NULL,
    subtitle TEXT DEFAULT '',
    tldr TEXT DEFAULT '',
    content_md TEXT NOT NULL,
    margin_items_json TEXT DEFAULT '[]',
    cover_image TEXT DEFAULT '',
    cover_caption TEXT DEFAULT '',
    category TEXT DEFAULT 'genel',
    tags_json TEXT DEFAULT '[]',
    author_id INTEGER REFERENCES authors(id) ON DELETE SET NULL,
    focus_keyword TEXT DEFAULT '',
    meta_title TEXT DEFAULT '',
    meta_description TEXT DEFAULT '',
    faq_json TEXT DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft', 'published', 'archived', 'trash')),
    published_at TEXT DEFAULT (datetime('now')),
    reading_time_min INTEGER DEFAULT 5,
    pdf_path TEXT DEFAULT '',
    pdf_size_kb INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(lang, slug)
  );

  CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
    title, subtitle, tldr, content_md, tags_json, category,
    content='articles', content_rowid='id',
    tokenize='unicode61 remove_diacritics 2'
  );

  CREATE TRIGGER IF NOT EXISTS articles_ai AFTER INSERT ON articles BEGIN
    INSERT INTO articles_fts(rowid, title, subtitle, tldr, content_md, tags_json, category)
    VALUES (new.id, new.title, new.subtitle, new.tldr, new.content_md, new.tags_json, new.category);
  END;

  CREATE TRIGGER IF NOT EXISTS articles_ad AFTER DELETE ON articles BEGIN
    INSERT INTO articles_fts(articles_fts, rowid, title, subtitle, tldr, content_md, tags_json, category)
    VALUES ('delete', old.id, old.title, old.subtitle, old.tldr, old.content_md, old.tags_json, old.category);
  END;

  CREATE TRIGGER IF NOT EXISTS articles_au AFTER UPDATE ON articles BEGIN
    INSERT INTO articles_fts(articles_fts, rowid, title, subtitle, tldr, content_md, tags_json, category)
    VALUES ('delete', old.id, old.title, old.subtitle, old.tldr, old.content_md, old.tags_json, old.category);
    INSERT INTO articles_fts(rowid, title, subtitle, tldr, content_md, tags_json, category)
    VALUES (new.id, new.title, new.subtitle, new.tldr, new.content_md, new.tags_json, new.category);
  END;

  CREATE TABLE IF NOT EXISTS glossary_terms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lang TEXT NOT NULL CHECK(lang IN ('tr', 'en', 'hu', 'pl')),
    term TEXT NOT NULL,
    definition TEXT NOT NULL,
    preferred_seo_term TEXT DEFAULT '',
    replace_from_json TEXT DEFAULT '[]',
    UNIQUE(lang, term)
  );

  CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    failed_attempts INTEGER DEFAULT 0,
    locked_until TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

// 1. Seed default dev admin (username: admin, pass: TirendazDev2026! — MUST change in prod)
db.prepare(`
  INSERT OR IGNORE INTO admin_users (username, email, password_hash)
  VALUES (?, ?, ?)
`).run('admin', 'admin@tirendaz.com', hashPassword('TirendazDev2026!'));

db.prepare(`INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)`).run('seo_assistant_enabled', 'true');

// 2. Seed Authors
const upsertAuthor = db.prepare(`
  INSERT OR IGNORE INTO authors (slug, name, email, affiliation, bio_tr, bio_en, bio_hu, bio_pl, avatar_url)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

upsertAuthor.run(
  'dr-murat-ozveri',
  'Dr. Murat Özveri',
  'murat@tirendaz.com',
  'Tirendâz Geleneksel Türk Okçuluğu, İstanbul',
  'Geleneksel Türk okçuluğunun yeniden canlandırılması alanında 2004 yılından bu yana saha araştırmaları, balistik ölçümler ve tarihî kaynak incelemeleri yürütmektedir.',
  'Researcher and practicing archer dedicated to the revival of Traditional Turkish Archery, historical sources, and field ballistics since 2004.',
  '2004 óta foglalkozik a hagyományos török íjászat újjáélesztésével, történeti forrásokkal és ballisztikai mérésekkel.',
  'Badacz i praktykujący łucznik zajmujący się odrodzeniem tradycyjnego łucznictwa tureckiego oraz balistyką terenową od 2004 roku.',
  'https://live.staticflickr.com/65535/55563354245_17821d2792.jpg'
);

upsertAuthor.run(
  'tirendaz-arastirma-grubu',
  'Tirendâz Araştırma Grubu',
  'iletisim@tirendaz.com',
  'Tirendâz Geleneksel Türk Okçuluğu, İstanbul',
  'Geleneksel okçuluk ekipmanları, yay imalatı, zihgîr kullanımı ve uluslararası müsabaka gözlemlerini belgeleyen araştırma ekibi.',
  'Research collective documenting traditional archery equipment, composite bowyery, thumb ring technique, and international competitions.',
  'A hagyományos íjászfelszereléseket, kompozit íjkészítést és nemzetközi versenyeket dokumentáló kutatócsoport.',
  'Zespół badawczy dokumentujący tradycyjny sprzęt łuczniczy, wytwarzanie łuków kompozytowych i zawody międzynarodowe.',
  'https://www.tirendaz.com/img/tirendaz_logo.png'
);

const author1 = db.prepare(`SELECT id FROM authors WHERE slug = ?`).get('dr-murat-ozveri');
const author2 = db.prepare(`SELECT id FROM authors WHERE slug = ?`).get('tirendaz-arastirma-grubu');

// 3. Seed Glossary Terms (powers reader hover tooltips AND rule-based SEO assistant)
const upsertGlossary = db.prepare(`
  INSERT OR IGNORE INTO glossary_terms (lang, term, definition, preferred_seo_term, replace_from_json)
  VALUES (?, ?, ?, ?, ?)
`);

upsertGlossary.run(
  'tr',
  'mecrâ',
  'Kısa okları uzun çekişli yaylarla atmak için kullanılan, kemik veya sert ağaçtan oyulmuş oluklu ok yatağı (nâvek/siper).',
  'mecrâ',
  JSON.stringify(['ok oluğu', 'kısa ok yatağı'])
);
upsertGlossary.run(
  'tr',
  'zihgîr',
  'Başparmak çekişinde kirişi tutmak ve temiz bırakış sağlamak için boynuz, kemik veya metalden yapılan geleneksel okçu yüzüğü.',
  'zihgîr',
  JSON.stringify(['parmak yüzüğü', 'okçu yüzüğü'])
);
upsertGlossary.run(
  'tr',
  'kepaze',
  'Yeni başlayan kemankeşlerin kol, omuz ve sırt kaslarını doğru forma alıştırmak için kullandığı düşük çekiş ağırlıklı eğitim yayı.',
  'kepaze',
  JSON.stringify(['eğitim yayı', 'alıştırma yayı'])
);
upsertGlossary.run(
  'en',
  'majra',
  'A grooved wooden or bone arrow guide allowing short, light flight arrows to be shot from a full-draw composite bow.',
  'majra',
  JSON.stringify(['arrow guide', 'overdraw trough'])
);
upsertGlossary.run(
  'en',
  'thumb ring',
  'A horn, bone, or metal ring (zihgîr) worn on the drawing thumb to lock and cleanly release the bowstring in Ottoman archery.',
  'Turkish thumb ring',
  JSON.stringify(['finger ring'])
);

// 4. Seed Sample Articles (TR, EN, HU, PL)
const upsertArticle = db.prepare(`
  INSERT OR IGNORE INTO articles (
    group_id, lang, slug, legacy_id, title, subtitle, tldr, content_md,
    margin_items_json, cover_image, cover_caption, category, tags_json,
    author_id, focus_keyword, meta_title, meta_description, status,
    published_at, reading_time_min, pdf_size_kb
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const marginItemsTr = JSON.stringify([
  {
    side: 'left',
    type: 'quote',
    text: 'Mecrâ yalnızca menzil rekorları için değil, düşman oklarının geri atılmasını imkânsız kılan bir savaş taktiği olarak da kullanılmıştır.',
    source: '16. Yüzyıl Okçuluk Risalesi'
  },
  {
    side: 'left',
    type: 'photo',
    imageUrl: 'https://live.staticflickr.com/65535/55563354245_17821d2792.jpg',
    caption: 'Şekil 2 · Zihgîr ve kiriş uyumu: başparmak çekişinde oluk hizasında serbest bırakış.'
  },
  {
    side: 'right',
    type: 'photo',
    imageUrl: 'https://live.staticflickr.com/65535/55283964386_4301b9ee59.jpg',
    caption: 'Şekil 3 · Şimşir ve kemik işçiliğiyle hazırlanmış geleneksel kılavuz detayları.'
  },
  {
    side: 'right',
    type: 'quote',
    text: 'Aynı 50 libre yayda 18 inçlik mecrâ oku, standart puta okuna kıyasla çıkış hızında %22’ye varan artış sağlamıştır.',
    source: 'Tirendâz Saha Kronograf Ölçümü'
  }
]);

upsertArticle.run(
  'grp-mecra-navek',
  'tr',
  'mecra-navek-tarihsel-gelisimi-ve-balistik-analizi',
  2958,
  'Mecrâ/Nâvek Aletinin Tarihsel Gelişimi, İmalatı ve Ok Uçuş Analizi',
  'Osmanlı menzil okçuluğunda kısa okların uzun yaylarla atılmasını sağlayan oluklu kılavuz sisteminin tarihçesi ve saha kronograf ölçümleri.',
  'Mecrâ (nâvek), normal yay çekiş boyundan daha kısa ve hafif okların yüksek hızla fırlatılmasını sağlayan oluklu kılavuzdur. Osmanlı menzil okçuluğunda hava direncini azaltarak rekor mesafelere ulaşmada belirleyici rol oynar.',
  `## 1. Tarihsel Köken ve Kaynaklar

Geleneksel Türk okçuluğunda mecrâ kullanımı yalnızca menzil meydanlarıyla sınırlı kalmamış, 16. yüzyıl el yazmalarında kale savunması ve atlı okçuluk taktikleri içinde de ayrıntılı biçimde tarif edilmiştir.

Tarihî metinlerde bu düzeneğin en önemli avantajı, yayın tam çekiş enerjisini çok daha kısa ve hafif bir oka aktarabilmesidir. Böylece okun namlu çıkış hızı artar, yörünge düzleşir ve rüzgâr sapması azalır.

![Saha testlerinde mecrâ kılavuzuyla atış hazırlığı](https://live.staticflickr.com/65535/55399310986_80ba3a21af.jpg)

## 2. İmalat ve Malzeme Seçimi

Oluk yapımında sürtünmesi düşük, lif yapısı sıkı sert ağaçlar (şimşir, kızılcık, abanoz) veya boynuz tercih edilir. Oluk çapının kullanılacak okun gövde kalınlığına göre hassas biçimde ayarlanması, okun çıkış anındaki yalpalanmasını engeller.

Atıcının başparmağına taktığı zihgîr ile yay elindeki kılavuzun uyumu, okun paradoks salınımını en aza indirir. Yeni başlayan kemankeşler önce kepaze yaylarla form oturtmadan bu düzeneğe geçmezler.

## 3. Başparmak Çekişi ve Balistik Ölçümler

Aynı 50 libre çekiş ağırlığına sahip bir Osmanlı kompozit yayında standart 28 inçlik puta oku ile 18 inçlik mecrâ oku kronograf önünde karşılaştırıldığında, çıkış hızında %22’ye varan belirgin bir artış gözlemlenmiştir.`,
  marginItemsTr,
  'https://live.staticflickr.com/65535/55619590335_48412e0b02.jpg',
  'Mecrâ/Nâvek düzeneği ve saha balistik testleri — Tirendâz Arşivi',
  'Ekipman & Balistik',
  JSON.stringify(['mecra', 'navek', 'menzil okculugu', 'balistik', 'zihgir']),
  author1.id,
  'mecrâ nâvek',
  'Mecrâ/Nâvek Tarihsel Gelişimi ve Ok Uçuş Analizi | Tirendâz',
  'Osmanlı okçuluğunda mecrâ (nâvek) aletinin tarihçesi, imalat aşamaları ve saha balistik hız ölçümleri.',
  'published',
  '2026-11-14',
  11,
  1240
);

upsertArticle.run(
  'grp-mecra-navek',
  'en',
  'manufacturing-and-ballistic-analysis-of-majra-navek',
  798,
  'Manufacturing Methodology and Flight Ballistic Analysis of Traditional Majra/Nâvek Systems',
  'Historical origins, boxwood-and-bone craftsmanship, and chronograph flight measurements of the Ottoman arrow guide.',
  'The majra (nâvek) is a grooved arrow guide enabling short, lightweight arrows to be launched at high velocity from full-draw Turkish composite bows.',
  `## 1. Historical Origins and Sources

In Traditional Turkish Archery, the majra was documented both in Ottoman flight archery treatises and 16th-century military manuscripts as a tactical device that prevented enemies from shooting recovered arrows back.

![Field preparation with a traditional majra arrow guide](https://live.staticflickr.com/65535/55399310986_80ba3a21af.jpg)

## 2. Craftsmanship and Thumb Ring Alignment

Dense hardwoods such as boxwood or cornelian cherry are hollowed to match the shaft diameter precisely. Clean release with a properly fitted thumb ring minimizes lateral paradox and preserves energy transfer.

## 3. Chronograph Ballistic Measurements

Testing an 18-inch flight arrow against a standard 28-inch target arrow from the same 50-lb composite bow demonstrated up to a 22% increase in initial launch velocity.`,
  JSON.stringify([
    {
      side: 'left',
      type: 'quote',
      text: 'Launching an 18-inch majra arrow from the same 50-lb composite bow yielded up to a 22% gain in initial velocity.',
      source: 'Tirendâz Field Chronograph Test'
    },
    {
      side: 'right',
      type: 'photo',
      imageUrl: 'https://live.staticflickr.com/65535/55283964386_4301b9ee59.jpg',
      caption: 'Figure 2 · Traditional boxwood and bone craftsmanship details.'
    }
  ]),
  'https://live.staticflickr.com/65535/55619590335_48412e0b02.jpg',
  'Traditional Majra/Nâvek arrow guide field testing — Tirendâz Archive',
  'Equipment & Ballistics',
  JSON.stringify(['majra', 'navek', 'flight archery', 'thumb ring', 'ottoman bow']),
  author1.id,
  'majra turkish archery',
  'Majra/Nâvek Manufacturing & Flight Ballistic Analysis | Tirendâz',
  'Historical background, manufacturing steps, and ballistic chronograph analysis of traditional Turkish majra/nâvek systems.',
  'published',
  '2026-11-14',
  10,
  1180
);

upsertArticle.run(
  'grp-yay-kabzasi',
  'tr',
  'osmanli-okculugunda-yay-kabzasinin-opulmesi-ritueli',
  2957,
  'Osmanlı Okçuluğunda Yay Kabzasının Öpülmesi Ritüeli',
  'Kemankeşlik geleneğinde yaya duyulan hürmetin yazılı kaynaklardaki izleri ve Okmeydanı tekke adabındaki yeri.',
  'Yay kabzasının öpülmesi, Osmanlı okçuluk tekkelerinde silahın kutsiyetini, ustaya hürmeti ve zihinsel odaklanmayı simgeleyen köklü bir gelenektir.',
  `## Kabza Adabı ve Yazılı Kaynaklar

Osmanlı kemankeşlik geleneğinde yay, yalnızca mekanik bir atış aracı değil; emanet ve edep simgesidir. Talim öncesinde ve kabza alma merasimlerinde yayın öpülerek alın hizasına götürülmesi, hem ustaya hem geleneğe duyulan saygıyı ifade eder.

## Modern Talimde Anlamı

Günümüz geleneksel okçuluk çalışmalarında bu ritüel, atıcının atış öncesi nefesini düzenlemesine ve zihinsel dikkatini toplamasına yardımcı olan bir odaklanma eşiği olarak yaşatılmaktadır.`,
  JSON.stringify([
    {
      side: 'right',
      type: 'quote',
      text: 'Kabza almak yalnızca bir teknik yeterlilik değil, bir ahlak ve sabır geleneğine dâhil olmaktır.',
      source: 'Okmeydanı Tekke Geleneği'
    }
  ]),
  'https://live.staticflickr.com/65535/55591125826_e86a5c40c5.jpg',
  'Osmanlı okçuluğunda yay tutuşu ve kabza adabı',
  'Tarih & Ritüel',
  JSON.stringify(['kabza', 'rituel', 'okmeydani', 'kemankes']),
  author1.id,
  'yay kabzası ritüeli',
  'Osmanlı Okçuluğunda Yay Kabzasının Öpülmesi Ritüeli | Tirendâz',
  'Osmanlı okçuluk geleneğinde yay kabzasının öpülmesi ritüelinin tarihî kökeni ve tekke adabındaki yeri.',
  'published',
  '2026-09-20',
  7,
  840
);

upsertArticle.run(
  'grp-sinir-tutkali',
  'tr',
  'hayvan-pacasindan-asil-tendonu-cikartma-ve-sinir-tutkali',
  2882,
  'Hayvan Paçasından Aşil Tendonu Çıkartma ve Sinir Tutkalı',
  'Kompozit Türk yayı imalatında kullanılan kollajen bazlı sinir (çega) tutkalının hazırlanışı ve sıcaklık kontrolü.',
  'Kompozit yayların esneklik ve yapışma direnci, doğru sıcaklıkta pişirilmiş hayvansal sinir tutkalına bağlıdır.',
  `## Aşil Tendonunun Ayrılması

Kompozit boynuz yayların sırt katmanında kullanılan sinir lifleri ve bu lifleri yapıştıran çega tutkalı, taze hayvan paçasından dikkatle ayrılan aşil tendonlarından elde edilir.

## Pişirme Sıcaklığı ve Kollajen Yapısı

Tutkalın 65–70 °C aralığında kaynatılmadan benmari usulü hazırlanması, kollajen zincirlerinin bozulmasını önler ve maksimum yapışma mukavemeti sağlar.`,
  JSON.stringify([
    {
      side: 'left',
      type: 'photo',
      imageUrl: 'https://live.staticflickr.com/65535/55582378700_d46e4b1781.jpg',
      caption: 'Sinir liflerinin kurutulması ve kompozit yay sırtına hazırlanması.'
    }
  ]),
  'https://live.staticflickr.com/65535/55582378700_d46e4b1781.jpg',
  'Geleneksel yay imalatında sinir (tendon) hazırlığı',
  'Malzeme & Zanaat',
  JSON.stringify(['sinir tutkali', 'tendon', 'kompozit yay', 'boynuz yay']),
  author2.id,
  'sinir tutkalı yapımı',
  'Aşil Tendonu Çıkartma ve Sinir Tutkalı Yapımı | Tirendâz',
  'Kompozit Türk yayı imalatında aşil tendonundan sinir tutkalı (çega) hazırlanışı ve teknik özellikleri.',
  'published',
  '2026-06-12',
  14,
  1520
);

upsertArticle.run(
  'grp-simsek-kirim',
  'tr',
  'simsek-yaylari-degerlendirme-kirim-tatar-modelleri',
  2872,
  'Şimşek Yayları Değerlendirme — 2. Bölüm: Kırım Tatar Yay Modelleri',
  'Farklı ok ağırlıklarıyla kronograf hız ölçümleri, çekiş eğrisi grafikleri ve saha atış izlenimleri.',
  'Kırım Tatar yay modellerinin saha kronograf ölçümleri, çekiş konforu ve ok hızı verimliliği açısından detaylı değerlendirmesi.',
  `## Test Yöntemi ve Ölçüm Düzeneği

Tüm ölçümler sabit çekiş boyunda, kalibre edilmiş kronograf ve 8 ila 12 gpp aralığındaki farklı ok ağırlıklarıyla tekrarlanabilir koşullar altında gerçekleştirilmiştir.

## Saha İzlenimleri

Kırım Tatar geometrisi, uzun çekiş boylarında bile yumuşak çekiş karakterini koruyarak hem hedef hem atlı okçuluk disiplinlerinde dengeli bir performans sunmaktadır.`,
  JSON.stringify([]),
  'https://live.staticflickr.com/65535/55569714207_80db160115.jpg',
  'Şimşek Kırım Tatar yayı saha performans testleri',
  'Yay İncelemesi',
  JSON.stringify(['simsek yayi', 'kirim tatar yayi', 'kronograf', 'yay testi']),
  author2.id,
  'Kırım Tatar yayı',
  'Şimşek Yayları Değerlendirme: Kırım Tatar Modelleri | Tirendâz',
  'Şimşek Kırım Tatar yay modellerinin kronograf hız ölçümleri, çekiş eğrisi ve saha incelemesi.',
  'published',
  '2026-04-08',
  9,
  980
);

// Sample HU and PL articles so all 4 languages work immediately out of the box
upsertArticle.run(
  'grp-mecra-navek',
  'hu',
  'a-majra-navek-torteneti-fejlodese-es-ballisztikai-elemzese',
  null,
  'A Majra/Nâvek történelmi fejlődése, készítése és ballisztikai elemzése',
  'Az oszmán távlövészetben használt rövid nyílvessző-vezető rendszer története és terepi sebességmérései.',
  'A majra (nâvek) egy vájatos nyílvezető, amely lehetővé teszi a rövid, könnyű távlövő vesszők nagy sebességű kilövését hagyományos török kompozit íjakból.',
  `## 1. Történelmi háttér

A hagyományos török íjászatban a majra nem csupán a távlövő rekordok elérésében játszott szerepet, hanem a 16. századi források szerint a várvédelemben is alkalmazták.

## 2. Ballisztikai mérések

Egy 50 fontos kompozit íjjal végzett kronográfos mérések során a rövid majra-vessző akár 22%-kal nagyobb kezdősebességet ért el a szabványos célvesszőhöz képest.`,
  JSON.stringify([
    {
      side: 'right',
      type: 'quote',
      text: 'Az 50 fontos kompozit íjjal kilőtt 18 hüvelykes majra-vessző akár 22%-kal nagyobb kezdősebességet mutatott.',
      source: 'Tirendâz Terepi Mérés'
    }
  ]),
  'https://live.staticflickr.com/65535/55619590335_48412e0b02.jpg',
  'Majra/Nâvek rendszer terepi vizsgálata — Tirendâz Archívum',
  'Felszerelés & Ballisztika',
  JSON.stringify(['majra', 'tavlovészet', 'torok ijaszat', 'zihgir']),
  author1.id,
  'török íjászat majra',
  'A Majra/Nâvek történelmi és ballisztikai elemzése | Tirendâz',
  'Az oszmán távlövészetben használt majra/nâvek nyílvezető története és ballisztikai vizsgálata.',
  'published',
  '2026-11-14',
  9,
  1120
);

upsertArticle.run(
  'grp-mecra-navek',
  'pl',
  'historia-wykonanie-i-analiza-balistyczna-majra-navek',
  null,
  'Historia, wykonanie i analiza balistyczna systemu Majra/Nâvek',
  'Prowadnica strzał stosowana w osmańskim łucznictwie dalekodystansowym oraz wyniki pomiarów na chronografie.',
  'Majra (nâvek) to żłobiona prowadnica umożliwiająca strzelanie krótkimi, lekkimi strzałami z tradycyjnych tureckich łuków kompozytowych z bardzo dużą prędkością początkową.',
  `## 1. Źródła historyczne

W tradycyjnym łucznictwie tureckim majra była opisywana zarówno w traktatach o strzelaniu na odległość, jak i w XVI-wiecznych źródłach wojskowych.

## 2. Pomiary balistyczne

Testy na chronografie z użyciem 50-funtowego łuku kompozytowego wykazały wzrost prędkości początkowej nawet o 22% w porównaniu ze standardową strzałą tarczową.`,
  JSON.stringify([
    {
      side: 'right',
      type: 'quote',
      text: 'Krótka 18-calowa strzała wystrzelona z majry osiągnęła prędkość początkową wyższą nawet o 22%.',
      source: 'Pomiary terenowe Tirendâz'
    }
  ]),
  'https://live.staticflickr.com/65535/55619590335_48412e0b02.jpg',
  'Testy terenowe prowadnicy Majra/Nâvek — Archiwum Tirendâz',
  'Sprzęt i Balistyka',
  JSON.stringify(['majra', 'lucznictwo tureckie', 'zekier', 'balistyka']),
  author1.id,
  'majra łucznictwo tureckie',
  'Historia i analiza balistyczna Majra/Nâvek | Tirendâz',
  'Historia, technika wykonania i pomiary balistyczne tradycyjnej tureckiej prowadnicy strzał majra/nâvek.',
  'published',
  '2026-11-14',
  9,
  1140
);

console.log('Seed completed cleanly ->', DB_PATH);
