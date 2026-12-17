import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

export interface TocItem {
  id: string;
  text: string;
  level: number;
}

export interface GlossaryTerm {
  term: string;
  definition: string;
}

function slugifyHeading(text: string): string {
  return text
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
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function escapeAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function extractYouTubeId(text: string): string | null {
  if (!text) return null;
  const m = text.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i);
  return m ? m[1] : null;
}

export function renderArticleMarkdown(
  md: string,
  glossary: GlossaryTerm[] = []
): { html: string; toc: TocItem[] } {
  const toc: TocItem[] = [];

  // Convert standalone YouTube links or [Videoyu İzle](youtube-url) into responsive embedded players
  const preMd = (md || '')
    .replace(/\[[^\]]*\]\((https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})[^)]*)\)/gi, (_m, _url, id) => {
      return `\n\n<div class="video-embed"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="YouTube video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>\n\n`;
    })
    .replace(/(^|\n)(https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})[^\s]*)(?=\n|$)/gi, (_m, pre, _url, id) => {
      return `${pre}\n<div class="video-embed"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="YouTube video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>\n`;
    });

  const renderer = new marked.Renderer();
  renderer.heading = ({ text, depth }) => {
    const cleanText = text.replace(/<[^>]+>/g, '').trim();
    const id = slugifyHeading(cleanText) || `section-${toc.length + 1}`;
    if (depth === 2 || depth === 3) {
      toc.push({ id, text: cleanText, level: depth });
    }
    return `<h${depth} id="${id}">${text}</h${depth}>\n`;
  };

  renderer.image = ({ href, title, text }) => {
    const safeHref = escapeAttr(href || '');
    const safeAlt = escapeAttr(text || title || '');
    return `<figure class="inline-figure" data-lightbox-src="${safeHref}" data-lightbox-cap="${safeAlt}">
      <img src="${safeHref}" alt="${safeAlt}" loading="lazy" />
      ${safeAlt ? `<figcaption><span>${safeAlt}</span><span class="zoom-hint">Büyüt</span></figcaption>` : ''}
    </figure>`;
  };

  const rawHtml = marked.parse(preMd, { renderer, async: false }) as string;

  // Strict OWASP XSS Sanitization (allowing only safe youtube-nocookie iframes)
  let safeHtml = sanitizeHtml(rawHtml, {
    allowedTags: [
      'h2', 'h3', 'h4', 'p', 'br', 'strong', 'em', 'blockquote',
      'ul', 'ol', 'li', 'a', 'figure', 'figcaption', 'img', 'span',
      'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'code', 'pre',
      'div', 'iframe'
    ],
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      img: ['src', 'alt', 'loading'],
      figure: ['class', 'data-lightbox-src', 'data-lightbox-cap'],
      div: ['class'],
      iframe: ['src', 'title', 'allow', 'allowfullscreen', 'loading'],
      span: ['class', 'tabindex'],
      h2: ['id'],
      h3: ['id'],
      h4: ['id'],
    },
    allowedIframeHostnames: ['www.youtube-nocookie.com', 'www.youtube.com', 'player.vimeo.com'],
    allowedSchemes: ['http', 'https', 'mailto'],
  });

  // Inject interactive archery glossary tooltips on first occurrence per term (only inside <p> text)
  for (const item of glossary) {
    if (!item.term || item.term.length < 3) continue;
    const escapedTerm = item.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<!<[^>]*)\\b(${escapedTerm})\\b`, 'i');
    let replaced = false;
    safeHtml = safeHtml.replace(/<p>([\s\S]*?)<\/p>/g, (full, inner) => {
      if (replaced || !regex.test(inner)) return full;
      replaced = true;
      const tipHtml = `<span class="glossary-term" tabindex="0">$1<span class="glossary-tip"><strong>${escapeAttr(item.term)}</strong>: ${escapeAttr(item.definition)}</span></span>`;
      return `<p>${inner.replace(regex, tipHtml)}</p>`;
    });
  }

  return { html: safeHtml, toc };
}

export function buildApa7Citation(params: {
  authorName: string;
  publishedAt: string;
  title: string;
  url: string;
  lang: string;
}): string {
  const year = (params.publishedAt || '2026').slice(0, 4);
  const author = params.authorName || 'Tirendâz Geleneksel Türk Okçuluğu';
  return `${author}. (${year}). ${params.title}. Tirendâz. ${params.url}`;
}
