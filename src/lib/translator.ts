import type { Lang } from '../i18n/translations';

/**
 * 4-Language Traditional Turkish Archery Terminology Dictionary
 * Protects domain terms BEFORE free machine translation and injects
 * exact archery terminology AFTER translation (Zero LLM, 100% Free).
 */
export interface ArcheryTermEntry {
  tr: string;
  en: string;
  hu: string;
  pl: string;
}

export const ARCHERY_DICTIONARY: ArcheryTermEntry[] = [
  { tr: 'geleneksel Türk okçuluğu', en: 'Traditional Turkish Archery', hu: 'hagyományos török íjászat', pl: 'tradycyjne łucznictwo tureckie' },
  { tr: 'menzil okçuluğu', en: 'flight archery (menzil)', hu: 'távlövészet (menzil)', pl: 'łucznictwo dalekodystansowe (menzil)' },
  { tr: 'başparmak çekişi', en: 'thumb draw', hu: 'hüvelykujjas húzás', pl: 'naciąg kciukowy (zekierowy)' },
  { tr: 'sinir tutkalı', en: 'sinew glue', hu: 'ínragasztó', pl: 'klej ścięgnowy' },
  { tr: 'boynuz yay', en: 'horn composite bow', hu: 'szaru kompozit íj', pl: 'łuk kompozytowy rogowy' },
  { tr: 'kompozit yay', en: 'composite bow', hu: 'kompozit íj', pl: 'łuk kompozytowy' },
  { tr: 'puta atışı', en: 'puta target shooting', hu: 'puta céllövészet', pl: 'strzelanie do celu puta' },
  { tr: 'darp atışı', en: 'darp armor-piercing shot', hu: 'darp átütő lövés', pl: 'strzał przebijający darp' },
  { tr: 'yay kabzası', en: 'bow grip (kabza)', hu: 'íjmarkolat (kabza)', pl: 'majdan łuku (kabza)' },
  { tr: 'çekiş boyu', en: 'draw length', hu: 'húzáshossz', pl: 'długość naciągu' },
  { tr: 'çekiş ağırlığı', en: 'draw weight', hu: 'húzóerő', pl: 'siła naciągu' },
  { tr: 'aşil tendonu', en: 'Achilles tendon', hu: 'Achilles-ín', pl: 'ścięgno Achillesa' },
  { tr: 'zihgîr', en: 'thumb ring (zihgîr)', hu: 'hüvelykgyűrű (zihgîr)', pl: 'zekier (zihgîr)' },
  { tr: 'zihgir', en: 'thumb ring (zihgîr)', hu: 'hüvelykgyűrű (zihgîr)', pl: 'zekier (zihgîr)' },
  { tr: 'mecrâ', en: 'majra (arrow guide)', hu: 'majra (nyílvezető)', pl: 'majra (prowadnica strzał)' },
  { tr: 'mecra', en: 'majra (arrow guide)', hu: 'majra (nyílvezető)', pl: 'majra (prowadnica strzał)' },
  { tr: 'nâvek', en: 'nâvek (arrow guide)', hu: 'nâvek (nyílvezető)', pl: 'nâvek (prowadnica strzał)' },
  { tr: 'kepaze', en: 'kepaze (training bow)', hu: 'kepaze (gyakorlóíj)', pl: 'kepaze (łuk treningowy)' },
  { tr: 'kemankeş', en: 'traditional archer (kemankeş)', hu: 'hagyományos íjász (kemankeş)', pl: 'tradycyjny łucznik (kemankeş)' },
  { tr: 'siper', en: 'siper (overdraw guard)', hu: 'siper (túlhúzó nyíltámasz)', pl: 'siper (podstawka nadciągowa)' },
  { tr: 'tirkeş', en: 'quiver (tirkeş)', hu: 'tegez (tirkeş)', pl: 'kołczan (tirkeş)' },
  { tr: 'kiriş', en: 'bowstring', hu: 'ideg', pl: 'cięciwa' },
  { tr: 'çile', en: 'bowstring (çile)', hu: 'íjideg (çile)', pl: 'cięciwa (çile)' },
  { tr: 'kabza', en: 'bow grip (kabza)', hu: 'markolat (kabza)', pl: 'majdan (kabza)' },
  { tr: 'kasan', en: 'kasan (bow limb rigid section)', hu: 'kaszan (íjkar merev része)', pl: 'kasan (sztywna część ramienia łuku)' },
  { tr: 'puta', en: 'puta target', hu: 'puta cél', pl: 'cel puta' },
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function lockTermsAndMarkdown(
  text: string,
  from: Lang,
  to: Lang
): { masked: string; restore: (translated: string) => string } {
  const tokens: Array<{ key: string; replacement: string }> = [];
  let working = text;

  // 1. Protect Markdown image/link URLs so translator never corrupts URLs
  working = working.replace(/(!?\[[^\]]*\]\()([^)]+)(\))/g, (_m, pre, url, post) => {
    const key = `XZURL${tokens.length}ZX`;
    tokens.push({ key, replacement: url });
    return `${pre}${key}${post}`;
  });

  // 2. Sort dictionary longest-first so multi-word phrases lock before single words
  const sorted = [...ARCHERY_DICTIONARY].sort((a, b) => b[from].length - a[from].length);
  for (const entry of sorted) {
    const srcTerm = entry[from];
    const dstTerm = entry[to];
    if (!srcTerm || !dstTerm) continue;
    const re = new RegExp(`(?<![\\p{L}])${escapeRegExp(srcTerm)}(?![\\p{L}])`, 'giu');
    working = working.replace(re, () => {
      const key = `XZTERM${tokens.length}ZX`;
      tokens.push({ key, replacement: dstTerm });
      return key;
    });
  }

  return {
    masked: working,
    restore(translated: string) {
      let out = translated;
      for (const tok of tokens) {
        out = out.replace(new RegExp(escapeRegExp(tok.key), 'gi'), tok.replacement);
      }
      return out;
    },
  };
}

async function translateChunkFree(chunk: string, from: Lang, to: Lang): Promise<string> {
  if (!chunk.trim()) return chunk;

  // Primary: Free Google Translate web endpoint (no API key, no LLM, supports TR/EN/HU/PL)
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'TirendazTranslator/1.0' },
      signal: AbortSignal.timeout(12000),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && Array.isArray(data[0])) {
        return data[0].map((seg: any) => seg[0] || '').join('');
      }
    }
  } catch {}

  // Fallback: MyMemory Free Translation API (no API key required)
  try {
    const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk.slice(0, 480))}&langpair=${from}|${to}`;
    const res = await fetch(mmUrl, { signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const data = await res.json();
      if (data?.responseData?.translatedText) {
        return data.responseData.translatedText;
      }
    }
  } catch {}

  // Offline / fallback: return original text with terms still replaced
  return chunk;
}

export async function translateWithTerminology(
  text: string,
  from: Lang,
  to: Lang
): Promise<string> {
  if (!text || !text.trim() || from === to) return text;

  const { masked, restore } = lockTermsAndMarkdown(text, from, to);

  // Split by paragraph so Markdown headings & line breaks stay intact
  const paragraphs = masked.split(/\n\n+/);
  const translatedParagraphs: string[] = [];

  for (const para of paragraphs) {
    const headingMatch = para.match(/^(#{1,4}\s+)(.*)$/s);
    if (headingMatch) {
      const trHeading = await translateChunkFree(headingMatch[2], from, to);
      translatedParagraphs.push(`${headingMatch[1]}${trHeading}`);
    } else {
      const trPara = await translateChunkFree(para, from, to);
      translatedParagraphs.push(trPara);
    }
  }

  return restore(translatedParagraphs.join('\n\n'));
}

export function slugifyForLang(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ğ/g, 'g')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 90) || `makale-${Date.now()}`;
}
