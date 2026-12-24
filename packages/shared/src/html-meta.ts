import { parseHttpUrl, resolveRelativeHttpUrl, type ParsedHttpUrl } from './net.js';
import { decodeHtmlEntities } from './url.js';

/**
 * 跨包统一的 HTML `<title>` / `og:title`、高分图标候选与 Web App Manifest 大图提取器（纯 ES2022）
 */

export interface IconCandidateItem {
  url: string;
  score: number;
}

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

function extractMaxIconDimension(sizes: string | undefined, href: string): number {
  let maxDim = 0;
  const sizeSource = `${sizes || ''} ${href}`;
  const re = /(\d{2,4})\s*x\s*(\d{2,4})/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sizeSource)) !== null) {
    const w = Number.parseInt(m[1]!, 10);
    const h = Number.parseInt(m[2]!, 10);
    if (Number.isFinite(w) && Number.isFinite(h) && w === h && w <= 2048) {
      if (w > maxDim) maxDim = w;
    }
  }
  if (maxDim === 0) {
    const nameDim = /(?:icon|logo|apple-touch-icon)[-_](\d{2,4})\.(?:png|webp|avif)/i.exec(href);
    if (nameDim?.[1]) {
      const d = Number.parseInt(nameDim[1], 10);
      if (d >= 16 && d <= 1024) maxDim = d;
    }
  }
  return maxDim;
}

export function scoreIconCandidate(
  rel: string,
  type: string | undefined,
  sizes: string | undefined,
  href: string,
  purpose?: string
): number {
  const lowerRel = rel.toLowerCase();
  const lowerType = (type || '').toLowerCase();
  const lowerHref = href.toLowerCase();
  const lowerPurpose = (purpose || '').toLowerCase();
  const isMaskIcon = lowerRel.includes('mask-icon');
  const isMonochrome =
    lowerPurpose.includes('monochrome') && !lowerPurpose.includes('any');
  const isSvg = lowerType.includes('svg') || /\.svg(?:[?#]|$)/i.test(lowerHref);
  let score = 10;

  if (isSvg) {
    // Safari mask-icon 与 manifest monochrome 图标多为纯黑单色剪影，优先级必须低于彩色 SVG 与高清彩色位图
    score += isMaskIcon || isMonochrome ? 25 : 105;
  }

  if (lowerRel.includes('apple-touch-icon') || lowerRel.includes('fluid-icon')) {
    score += 82;
  } else if (lowerRel.includes('icon') && !isMaskIcon) {
    score += 50;
  } else if (isMaskIcon) {
    score += 22;
  }

  const maxDim = extractMaxIconDimension(sizes, lowerHref);
  if (maxDim >= 180 && maxDim <= 1024) {
    score += 48;
  } else if (maxDim >= 120 && maxDim < 180) {
    score += 38;
  } else if (maxDim >= 96) {
    score += 28;
  } else if (maxDim >= 64) {
    score += 18;
  } else if (maxDim >= 48) {
    score += 8;
  } else if (maxDim > 0 && maxDim <= 24) {
    score -= 18;
  } else if (maxDim > 24 && maxDim <= 36) {
    score -= 6;
  }

  if (lowerPurpose.includes('monochrome') && !lowerPurpose.includes('any')) {
    score -= 40;
  }

  if (/\.webp(?:[?#]|$)/i.test(lowerHref) || lowerType.includes('webp')) {
    score += 18;
  } else if (/\.png(?:[?#]|$)/i.test(lowerHref) || lowerType.includes('png')) {
    score += 16;
  } else if (/\.ico(?:[?#]|$)/i.test(lowerHref)) {
    score += 4;
  }

  return score;
}

export function extractManifestIconCandidates(
  rawManifestJson: string,
  manifestUrlOrParsed: string | ParsedHttpUrl
): IconCandidateItem[] {
  const base =
    typeof manifestUrlOrParsed === 'string'
      ? parseHttpUrl(manifestUrlOrParsed)
      : manifestUrlOrParsed;
  if (!base || !rawManifestJson) return [];

  try {
    const parsed = JSON.parse(rawManifestJson) as {
      icons?: Array<{
        src?: unknown;
        sizes?: unknown;
        type?: unknown;
        purpose?: unknown;
      }>;
    };
    if (!parsed || !Array.isArray(parsed.icons)) return [];

    const out: IconCandidateItem[] = [];
    const seen = new Set<string>();
    for (const item of parsed.icons) {
      if (!item || typeof item.src !== 'string' || !item.src.trim()) continue;
      const resolved = resolveRelativeHttpUrl(base, item.src.trim());
      if (!resolved || seen.has(resolved)) continue;
      seen.add(resolved);

      const typeStr = typeof item.type === 'string' ? item.type : undefined;
      const sizesStr = typeof item.sizes === 'string' ? item.sizes : undefined;
      const purposeStr = typeof item.purpose === 'string' ? item.purpose : undefined;
      out.push({
        url: resolved,
        score: scoreIconCandidate('icon', typeStr, sizesStr, item.src, purposeStr),
      });
    }
    out.sort((a, b) => b.score - a.score);
    return out;
  } catch {
    return [];
  }
}

export function extractHtmlHeadSnippet(html: string, maxChars = 120_000): string {
  const capped = html.length > maxChars ? html.slice(0, maxChars) : html;
  const headEnd = capped.search(/<\/head\s*>/i);
  return headEnd !== -1 ? capped.slice(0, headEnd + 7) : capped;
}

export function extractHtmlMeta(
  html: string,
  baseUrlOrParsed: string | ParsedHttpUrl
): {
  title: string;
  iconUrl: string;
  iconCandidates: string[];
  manifestUrl?: string;
} {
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
    return { title, iconUrl: '', iconCandidates: [] };
  }

  const candidates: IconCandidateItem[] = [];
  let manifestUrl: string | undefined;
  const linkRe = /<link\b[^>]*>/gi;
  let lm: RegExpExecArray | null;
  while ((lm = linkRe.exec(snippet)) !== null) {
    const attrs = parseHtmlTagAttributes(lm[0]);
    const rel = (attrs.rel || '').toLowerCase();
    const href = (attrs.href || '').trim();
    if (!href) continue;

    if (!manifestUrl && /\bmanifest\b/.test(rel)) {
      const resolvedManifest = resolveRelativeHttpUrl(base, href);
      if (resolvedManifest) {
        manifestUrl = resolvedManifest;
      }
      continue;
    }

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

  const orderedUrls: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (u: string) => {
    if (u && !seen.has(u)) {
      seen.add(u);
      orderedUrls.push(u);
    }
  };

  for (const c of candidates) {
    pushUnique(c.url);
  }
  // 补充常见站点根目录 180×180 高清 iOS 图标与默认 favicon 兜底
  const defaultFavicon = `${base.origin}/favicon.ico`;
  const rootAppleTouch = `${base.origin}/apple-touch-icon.png`;
  const primaryIconUrl = candidates[0]?.url || defaultFavicon;

  if (candidates.length === 0 || (candidates[0] && candidates[0].score < 110)) {
    pushUnique(rootAppleTouch);
  }
  pushUnique(defaultFavicon);

  return {
    title: title || base.hostname,
    iconUrl: primaryIconUrl,
    iconCandidates: orderedUrls,
    manifestUrl,
  };
}
