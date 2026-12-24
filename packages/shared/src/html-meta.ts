import { parseHttpUrl, resolveRelativeHttpUrl, type ParsedHttpUrl } from './net.js';
import { decodeHtmlEntities } from './url.js';

/**
 * 跨包统一的 HTML `<title>` / `og:title` 与最佳高分 Favicon 提取器（纯 ES2022）
 */

export function parseHtmlTagAttributes(tagStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(tagStr)) !== null) {
    const key = m[1]!.toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    attrs[key] = val;
  }
  return attrs;
}

export function scoreIconCandidate(
  rel: string,
  type: string | undefined,
  sizes: string | undefined,
  href: string
): number {
  const lowerRel = rel.toLowerCase();
  const lowerType = (type || '').toLowerCase();
  const lowerHref = href.toLowerCase();
  let score = 10;

  if (lowerType.includes('svg') || /\.svg(?:[?#]|$)/i.test(lowerHref)) {
    score += 95;
  }
  if (lowerRel.includes('apple-touch-icon')) {
    score += 80;
  } else if (lowerRel.includes('icon') && !lowerRel.includes('mask-icon')) {
    score += 50;
  } else if (lowerRel.includes('mask-icon')) {
    score += 30;
  }

  const sizeMatch = /(\d+)\s*x\s*(\d+)/i.exec(sizes || '');
  if (sizeMatch) {
    const dim = Number.parseInt(sizeMatch[1]!, 10);
    if (dim >= 120 && dim <= 256) score += 35;
    else if (dim >= 64) score += 25;
    else if (dim >= 32) score += 12;
  }

  if (/\.webp(?:[?#]|$)/i.test(lowerHref) || lowerType.includes('webp')) {
    score += 18;
  } else if (/\.png(?:[?#]|$)/i.test(lowerHref) || lowerType.includes('png')) {
    score += 15;
  } else if (/\.ico(?:[?#]|$)/i.test(lowerHref)) {
    score += 4;
  }

  return score;
}

export function extractHtmlHeadSnippet(html: string, maxChars = 120_000): string {
  const capped = html.length > maxChars ? html.slice(0, maxChars) : html;
  const headEnd = capped.search(/<\/head\s*>/i);
  return headEnd !== -1 ? capped.slice(0, headEnd + 7) : capped;
}

export function extractHtmlMeta(
  html: string,
  baseUrlOrParsed: string | ParsedHttpUrl
): { title: string; iconUrl: string } {
  const base =
    typeof baseUrlOrParsed === 'string' ? parseHttpUrl(baseUrlOrParsed) : baseUrlOrParsed;
  const snippet = extractHtmlHeadSnippet(html);

  let title = '';
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(snippet);
  if (titleMatch?.[1]) {
    title = decodeHtmlEntities(titleMatch[1]);
  }

  if (!title) {
    const metaRe = /<meta\b[^>]*>/gi;
    let mm: RegExpExecArray | null;
    while ((mm = metaRe.exec(snippet)) !== null) {
      const attrs = parseHtmlTagAttributes(mm[0]);
      const prop = (attrs.property || attrs.name || '').toLowerCase();
      if ((prop === 'og:title' || prop === 'twitter:title') && attrs.content) {
        title = decodeHtmlEntities(attrs.content);
        if (title) break;
      }
    }
  }

  if (!base) {
    return { title, iconUrl: '' };
  }

  const candidates: Array<{ url: string; score: number }> = [];
  const linkRe = /<link\b[^>]*>/gi;
  let lm: RegExpExecArray | null;
  while ((lm = linkRe.exec(snippet)) !== null) {
    const attrs = parseHtmlTagAttributes(lm[0]);
    const rel = (attrs.rel || '').toLowerCase();
    const href = (attrs.href || '').trim();
    if (!href) continue;
    if (rel.includes('icon') || rel.includes('apple-touch-icon')) {
      const resolved = resolveRelativeHttpUrl(base, href);
      if (resolved) {
        candidates.push({
          url: resolved,
          score: scoreIconCandidate(rel, attrs.type, attrs.sizes, href),
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return {
    title: title || base.hostname,
    iconUrl: candidates[0]?.url || `${base.origin}/favicon.ico`,
  };
}
