# Tirendâz Web Yenileme — Kalan Adımlar & Devam Yönlendirmesi

Bu doküman, `tirendaz-web` projesinde **tamamlanan fazların özetini** ve **kalan 3 fazın (Faz 8, Faz 9, Faz 10)** adım adım nasıl devam ettirileceğini içerir. Yeni bir oturumda çalışmaya dönerken bu dosyayı referans göstererek kaldığın yerden doğrudan devam edebilirsin.

---

## 1. Mevcut Durum (Tamamlananlar — Faz 0 → Faz 7)

- **Mimari:** Astro 5 (`output: 'server'`, `@astrojs/node` standalone) + Node.js yerleşik `node:sqlite` (WAL + FTS5) — tek süreç, düşük RAM'li VPS uyumlu.
- **Tasarım:** Onaylanan **B1 — Menzil Müze** teması (`Newsreader` + `Plus Jakarta Sans`, EXARC tarzı makale başlığı, sağ/sol kenar alıntı ve fotoğrafları, sağ altta tema/yazı boyutu/odak modu kontrolü, anasayfada 3D Three.js interaktif Osmanlı boynuz yayı).
- **Diller:** 4 dil desteği (**TR / EN / HU / PL**) + ücretsiz, **sıfır LLM API** kullanan terminoloji korumalı makale bazlı otomatik çeviri.
- **İçerik:** WordPress WXR arşivinden **352 TR + 115 EN = 467 içerik** (2008–2026), 24 gerçek yazar profili, eski `?page_id=XXX` → `301` yönlendirmeleri, videolar (gömülü YouTube oynatıcı), haberler, galeriler, yayınlar ve ayrı Hakkımızda sayfası (kuruluş **2004**, Dr. Murat Özveri).
- **Yönetim Paneli (`/yonetim`):** `scrypt` parola hash, 5 hatalı denemede 15 dk kilit, şifremi unuttum e-posta akışı, 14 günlük trafik/PDF grafiği, Quill WYSIWYG editörü, sıralı Word (`.docx`) & PDF içe aktarıcı, tek tuşla açılıp kapanabilen kural tabanlı (sıfır LLM) SEO Asistanı, yazar ve sözlük yönetimi.
- **PDF & UX:** `pdfmake` + Roboto TTF (TR/HU/PL tam karakter desteği) ile filigranlı + APA 7 atıflı PDF indirme, `Ctrl+K` anlık arama, okuma ilerleme çubuğu, sesli dinleme (TTS), kaldığın yerden devam et bildirimi, kopyalama koruması + APA 7 atıf + görünmez zero-width filigran, çerezsiz (KVKK/GDPR uyumlu) analitik.
- **SEO / GEO:** JSON-LD (`Organization`, `WebSite`, `Article`, `BreadcrumbList`, `ProfilePage`), çok dilli `sitemap.xml` (`hreflang`), `robots.txt`, `llms.txt` ve özet tabanlı `rss.xml`.

### Sabit Proje Kısıtları (Tüm Kalan Fazlarda Korunacak)
1. **Hiçbir zaman LLM API kullanılmayacak** (SEO asistanı ve çeviri %100 kural tabanlı / ücretsiz kalacak).
2. **Düşük kapasiteli host hedefi** korunacak (PostgreSQL, Redis veya Docker eklenmeyecek; tek Node.js + SQLite).
3. **Kullanıcı (okuyucu) girişi olmayacak**; yalnızca `/yonetim` admin girişi bulunacak.
4. **Çerezsiz analitik** korunacak (takip/analitik çerezi eklenmeyecek).
5. **Kopyalama koruması + APA 7 atıf** ve **tek tıkla aç/kapa SEO Asistanı** bozulmayacak.

---

## 2. Yerel Sunucuyu Ayağa Kaldırma (PowerShell)

Kalan adımlara başlamadan önce yerel derleme ve sunucuyu başlatmak için:

```powershell
$env:ASTRO_TELEMETRY_DISABLED='1'
npm.cmd run build
$env:PORT='4321'; $env:HOST='127.0.0.1'; node ./dist/server/entry.mjs
```

- Site: `http://127.0.0.1:4321/tr/`
- Admin Paneli: `http://127.0.0.1:4321/yonetim/login` (Canlıya çıkmadan önce `.env` ve veritabanındaki admin parolasını mutlaka değiştirin.)

---

## 3. Kalan Adımlar

### Faz 8 — Performans, Mobil & Erişilebilirlik Denetimi
**Kullanılacak Skiller:** `.agents/skills/web-design-guidelines/SKILL.md`, `.agents/skills/seo-audit/SKILL.md`

**Yapılacaklar:**
1. **Mobil Uyumluluk (390px & 768px):** Anasayfa, 3D yay modülü, makale okuma sayfası (EXARC kenar notlarının mobilde akışa düzgün girmesi), arama/yıl filtresi ve yönetim paneli ekranlarının taşma/dokunma alanı kontrolü.
2. **Performans & Core Web Vitals:**
   - Sayfa yanıt süreleri (SSR TTFB) ve SQLite sorgu indekslerinin kontrolü.
   - Tüm makale/galeri görsellerinde `loading="lazy"` ve `decoding="async"`, kapak görselinde `fetchpriority="high"` kontrolü.
   - 3D Three.js sahnesinin mobilde/düşük GPU'da performansı (görünür alanda değilken `IntersectionObserver` ile render duraklatma ve WebGL fallback kontrolü).
   - Statik asset önbellekleme başlıkları (`Cache-Control`).
3. **Erişilebilirlik (A11y):**
   - Başlık hiyerarşisi (`h1` → `h2` → `h3`), renk kontrastı (WCAG AA), klavye ile gezinme (`Tab`, `Esc`, `Ctrl+K`), `aria-label` ve `alt` metinleri.
4. Tespit edilen sorunların giderilmesi, tekrar build alınıp doğrulanması ve GitHub'a pushlanması.

**Devam etmek için kullanabileceğin prompt:**
> `KALAN_ADIMLAR.md` dosyasını oku ve **Faz 8 (Performans, Mobil & Erişilebilirlik Denetimi)** adımını `web-design-guidelines` ve `seo-audit` skilleriyle uygula. Bulguları düzeltip raporla, onayımı aldıktan sonra Faz 9'a geçelim.

---

### Faz 9 — Tam Kapsamlı OWASP WSTG Web Uygulama Pentesti (2 Aşamalı)
**Kullanılacak Skiller:** `.agents/skills/web-security-review/SKILL.md`, `.agents/skills/owasp-top-10-testing/SKILL.md`

**Kapsam & Kurallar:**
- **Hedef:** Yalnızca yerel test sunucusu (`http://127.0.0.1:4321` ve alt path'leri). Başka hiçbir dış domaine istek atılmayacak.
- **Sıra:** Önce pasif keşif ve bilgi toplama → sonra zafiyet taraması → en son exploit denemeleri.
- **Raporlama:** Her adımda ne yapıldığı, hangi **OWASP WSTG** test case ID'sine karşılık geldiği ve hangi araçların kullanıldığı detaylı yazılacak.

#### Aşama 1 — Anonim (Login Olmadan) Testler
- HTTP güvenlik başlıkları (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` üretim notu) ve sunucu bilgi sızıntısı (`WSTG-INFO-02`, `WSTG-CONF-07`).
- Arama (`/tr/arama`, `/api/search`), makale slug (`/tr/makaleler/[slug]`), yazar slug ve legacy `?page_id=` parametrelerinde **SQL Injection** ve FTS5 operatör enjeksiyonu denemeleri (`WSTG-INPV-05`).
- Arama sorguları, dil parametresi ve yönlendirmelerde **Reflected XSS** ve **Open Redirect** denemeleri (`WSTG-INPV-01`, `WSTG-CLNT-04`).
- PDF indirme (`/api/pdf/[lang]/[slug]`) ve `/uploads/` yollarında **Path Traversal / LFI** denemeleri (`WSTG-ATHZ-01`).
- `/yonetim/*` ve `/api/admin/*` uç noktalarına oturumsuz erişim denemeleri (`WSTG-ATHZ-02`).
- Login brute-force kilitlemesi (5 deneme / 15 dk), şifre sıfırlama (`sifremi-unuttum`) kullanıcı varlığı sızıntısı (anti-enumeration) ve token tahmini (`WSTG-ATHN-03`, `WSTG-IDNT-04`).
- `Origin` / `Host` / `X-Forwarded-Host` manipülasyonu ile **CSRF** atlatma denemeleri (`WSTG-SESS-05`).

> **Durma Noktası:** Aşama 1 bittiğinde, yetkili (authenticated) test gerektiren tüm admin endpoint ve işlevleri listelenip kullanıcıdan test admin hesabı onayı alınır.

#### Aşama 2 — Yetkili (Admin Oturumu ile) Testler
- Makale editöründe (Quill HTML / Markdown / EXARC kenar blokları) **Stored XSS** ve HTML sanitization kontrolü (`WSTG-INPV-02`).
- Görsel yükleme ve Word/PDF içe aktarıcı (`/api/admin/import-doc`) uç noktalarında zararlı dosya yükleme (sahte MIME, `.svg` içinde script, polyglot, dev dosya DoS, zip-bomb `.docx`) testleri (`WSTG-BUSL-08`, `WSTG-BUSL-09`).
- Yazar/makale/sözlük düzenleme ve silme işlemlerinde **IDOR / Yetki Kontrolü** (`WSTG-ATHZ-04`).
- Çeviri (`/api/admin/translate`) ve medya uç noktalarında **SSRF** veya komut enjeksiyonu kontrolü (`WSTG-INPV-12`, `WSTG-INPV-19`).
- Oturum yönetimi: `HttpOnly`, `SameSite=Strict`, `Secure` (HTTPS), çıkışta ve şifre sıfırlama sonrası tüm oturumların geçersiz kılınması (`WSTG-SESS-01`, `WSTG-SESS-06`).
- Tüm bulguların düzeltilmesi, düzeltmelerin tekrar test edilerek doğrulanması ve pentest raporunun kaydedilmesi.

**Devam etmek için kullanabileceğin prompt:**
> `KALAN_ADIMLAR.md` dosyasını oku ve **Faz 9 (OWASP WSTG Pentest)** adımına **Aşama 1 (Anonim testler)** ile başla. Yalnızca `http://127.0.0.1:4321` hedefine test yap, her adımı OWASP WSTG ID'si ve kullandığın araçla raporla; Aşama 1 bitince yetkili test listesini sun ve onayımı bekle.

---

### Faz 10 — Canlıya Alma (VPS Kurulumu) & Lansman Günü Flickr Görsel Göçü
**Önerilen Minimum VPS Altyapısı:**
- **CPU / RAM / Disk:** 1 vCPU, 1 GB RAM (minimum 512 MB), 20 GB NVMe SSD
- **İşletim Sistemi:** Ubuntu 24.04 LTS
- **Runtime:** Node.js 24/26 LTS (SQLite yerleşik, ekstra veritabanı sunucusu gerekmez)
- **Reverse Proxy & SSL:** Caddy (otomatik Let's Encrypt HTTPS + HTTP/3) veya Nginx + Certbot

**Yapılacaklar:**
1. **Lansman Günü Flickr Göç Script'i (`src/db/migrate-flickr.mjs`):**
   - Veritabanındaki tüm `staticflickr.com` / `flickr.com` görsel URL'lerini (kapak, makale içi ve kenar fotoğrafları) tarayıp `public/uploads/flickr/` altına indirir.
   - Veritabanındaki URL'leri yerel `/uploads/flickr/...` yollarıyla günceller; geri dönüş (rollback) için orijinal Flickr URL eşleşmesini JSON yedek dosyasına yazar.
   - Kırık veya erişilemeyen görselleri ayrı bir raporda listeler.
2. **Üretim Konfigürasyon Dosyaları (`deploy/`):**
   - `deploy/Caddyfile`: `tirendaz.com` ve `www.tirendaz.com` otomatik HTTPS, gzip/zstd sıkıştırma, `/_astro/*` ve `/uploads/*` için uzun süreli `Cache-Control`, HSTS başlığı.
   - `deploy/tirendaz.service`: `systemd` servis tanımı (otomatik yeniden başlatma, `.env` yükleme, kısıtlı kullanıcı hakları).
   - `deploy/backup.sh`: Günlük SQLite güvenli online yedeği (`sqlite3 .backup` veya Node WAL checkpoint) + `/uploads` arşivi için cron script'i.
3. **Lansman Kontrol Listesi:**
   - `.env` içinde güçlü `SMTP_*` bilgileri, `SITE_URL=https://www.tirendaz.com`, yeni güçlü admin parolası.
   - DNS geçişi (Cloudflare veya doğrudan VPS A/AAAA kaydı) ve eski `?page_id=XXX` → `301` yönlendirmelerinin canlıda doğrulanması.
   - Google Search Console & Bing Webmaster Tools'a `https://www.tirendaz.com/sitemap.xml` gönderimi.

**Devam etmek için kullanabileceğin prompt:**
> `KALAN_ADIMLAR.md` dosyasını oku ve **Faz 10 (VPS Kurulumu ve Lansman Günü Flickr Göçü)** adımını hazırla: `src/db/migrate-flickr.mjs` script'ini ve `deploy/` altındaki `Caddyfile`, `tirendaz.service`, `backup.sh` dosyalarını oluşturup GitHub'a pushla.
