import type { ProjectEnvTone } from './schema.js';

/** 卡片与书签强调色预设色板（与 Web/Extension 共用） */
export const ACCENT_COLOR_PALETTE = [
  '#2563EB',
  '#0EA5E9',
  '#0D9488',
  '#10B981',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#F59E0B',
  '#EF4444',
  '#0F172A',
] as const;

/** 分组标签 8 色强调色板 */
export const GROUP_ACCENT_PALETTE = [
  '#2563EB',
  '#6366F1',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#F97316',
  '#EC4899',
  '#0F172A',
] as const;

/** 多环境标签全部可用色系 */
export const PROJECT_ENV_TONES: readonly ProjectEnvTone[] = [
  'cyan',
  'indigo',
  'amber',
  'violet',
  'emerald',
  'slate',
] as const;

const NAMED_HTML_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  middot: '·',
  copy: '©',
};

const HTTP_URL_PARTS_RE = /^(https?):\/\/([^/?#]+)([^?#]*)/i;
const BADGE_CHAR_STRIP_RE = /[^a-zA-Z0-9\u4e00-\u9fa5]/g;

/**
 * 归一化 HTTP/HTTPS URL：自动去除首尾空格，缺省协议时补齐 `https://`
 */
export function normalizeHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  const schemeMatch = /^(https?):\/\//i.exec(trimmed);
  if (schemeMatch) {
    return `${schemeMatch[1]!.toLowerCase()}://${trimmed.slice(schemeMatch[0].length)}`;
  }
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  return `https://${trimmed}`;
}

function stripDefaultPort(scheme: string, host: string): string {
  if (scheme === 'http' && host.endsWith(':80')) {
    return host.slice(0, -3);
  }
  if (scheme === 'https' && host.endsWith(':443')) {
    return host.slice(0, -4);
  }
  return host;
}

function extractHostname(url: string): string {
  const normalized = normalizeHttpUrl(url);
  const match = HTTP_URL_PARTS_RE.exec(normalized);
  if (!match) {
    return '';
  }
  let host = match[2]!.toLowerCase();
  // 去除可能存在的 userinfo (user:pass@host)
  const atIdx = host.lastIndexOf('@');
  if (atIdx !== -1) {
    host = host.slice(atIdx + 1);
  }
  // 处理 IPv6 字面量 `[::1]:8080`
  if (host.startsWith('[')) {
    const endBracket = host.indexOf(']');
    return endBracket !== -1 ? host.slice(0, endBracket + 1) : host;
  }
  const colonIdx = host.indexOf(':');
  return colonIdx !== -1 ? host.slice(0, colonIdx) : host;
}

/**
 * 提取短域名显示文本：`host`（含非默认端口）+ 非根 `pathname`，去除协议、查询串与哈希。
 * 纯 ES2022 实现，零 DOM/Node 依赖。
 */
export function formatShortHost(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) {
    return '';
  }
  const match = HTTP_URL_PARTS_RE.exec(trimmed);
  if (!match) {
    return trimmed;
  }
  const scheme = match[1]!.toLowerCase();
  let authority = match[2]!;
  const atIdx = authority.lastIndexOf('@');
  if (atIdx !== -1) {
    authority = authority.slice(atIdx + 1);
  }
  const host = stripDefaultPort(scheme, authority.toLowerCase());
  const pathname = match[3] || '';
  return host + (pathname && pathname !== '/' ? pathname : '');
}

/**
 * 为 L4 首字徽章推导 1~2 位大写字母/中文字符：
 * 优先取清洗后的标题前 2 字符；标题为空或无有效字符时回退至域名主机名；最终兜底 `'KT'`。
 */
export function deriveFallbackLetters(title: string, url: string): string {
  const cleanTitle = title.trim().replace(BADGE_CHAR_STRIP_RE, '');
  if (cleanTitle) {
    return Array.from(cleanTitle).slice(0, 2).join('').toUpperCase();
  }

  const host = extractHostname(url).replace(/^www\./, '');
  const cleanHost = host.replace(BADGE_CHAR_STRIP_RE, '');
  if (cleanHost) {
    return Array.from(cleanHost).slice(0, 2).join('').toUpperCase();
  }

  return 'KT';
}

/**
 * 单遍解码常见 HTML 命名实体与十进制/十六进制数字字符实体（避免二次反转义），并压缩空白字符。
 */
export function decodeHtmlEntities(input: string): string {
  if (!input) {
    return '';
  }
  return input
    .replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|([a-zA-Z]+));/g, (raw, hex?: string, dec?: string, name?: string) => {
      if (hex) {
        const codePoint = Number.parseInt(hex, 16);
        if (Number.isFinite(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff) {
          return String.fromCodePoint(codePoint);
        }
        return raw;
      }
      if (dec) {
        const codePoint = Number.parseInt(dec, 10);
        if (Number.isFinite(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff) {
          return String.fromCodePoint(codePoint);
        }
        return raw;
      }
      if (name) {
        const mapped = NAMED_HTML_ENTITIES[name.toLowerCase()];
        if (mapped !== undefined) {
          return mapped;
        }
      }
      return raw;
    })
    .replace(/\s+/g, ' ')
    .trim();
}
