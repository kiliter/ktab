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

/**
 * 根据环境名称自动推导标准环境色系（与服务端 Agent API 语义全端统一）：
 * 生产→emerald、灰度→amber、测试→violet、开发→indigo、本地/内网→cyan、其他→slate
 */
export function inferEnvTone(label: string): ProjectEnvTone {
  const normalized = (label || '').trim().toLowerCase();
  if (/灰度|预发|准生产|预生产|预演|pre-?prod|staging|stage|(?<![a-z])pre(?![a-z])|gray/.test(normalized)) {
    return 'amber';
  }
  if (/生产|正式|线上|公网|主站|prod|live/.test(normalized)) return 'emerald';
  if (/测试|联调|体验|sit|uat|qa|test/.test(normalized)) return 'violet';
  if (/开发|dev/.test(normalized)) return 'indigo';
  if (/本地|内网|局域|local|lan/.test(normalized)) return 'cyan';
  return 'slate';
}

/** PocketBase 集合文本列最大字符上限契约（防止超长标题触发 HTTP 400 丢弃同步） */
export const PB_FIELD_LIMITS = {
  groupName: 120,
  title: 200,
  subtitle: 240,
  url: 2048,
  iconValue: 260_000,
  wallpaperName: 120,
} as const;

export function clampText(value: string | undefined | null, maxLen: number): string {
  if (!value) return '';
  return value.length <= maxLen ? value : value.slice(0, maxLen);
}

export function toErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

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

const HTTP_URL_PARTS_RE = /^(https?):\/\/([^/?#\s]+)([^?#\s]*)/i;
const BADGE_CHAR_STRIP_RE = /[^a-zA-Z0-9\u4e00-\u9fa5]/g;
const DANGEROUS_SCHEME_PREFIX_RE =
  /^(?:javascript|vbscript|data|blob|file|about|chrome|chrome-extension|moz-extension|edge|mailto|tel|ftp|ws|wss):/i;
const NON_PORT_SCHEME_RE = /^(?!https?:\/\/)[a-z][a-z0-9+.-]*:(?!\d{1,5}(?:[/?#]|$))/i;

/**
 * 判断字符串是否为显式 http:// 或 https:// URL
 */
export function isHttpUrl(url: string): boolean {
  return /^https?:\/\/[^/\s]+/i.test(url.trim());
}

/**
 * 归一化 HTTP/HTTPS URL：自动去除首尾空格，缺省协议时补齐 `https://`；
 * 严格拦截 `javascript:` / `data:` / `file:` / `ftp:` 等非 HTTP(S) 协议并返回空串 `''`。
 */
export function normalizeHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  if (DANGEROUS_SCHEME_PREFIX_RE.test(trimmed) || NON_PORT_SCHEME_RE.test(trimmed)) {
    return '';
  }
  const schemeMatch = /^(https?):\/\//i.exec(trimmed);
  if (schemeMatch) {
    const rest = trimmed.slice(schemeMatch[0].length);
    if (!rest || /^[\s/?#]/.test(rest)) return '';
    return `${schemeMatch[1]!.toLowerCase()}://${rest}`;
  }
  if (trimmed.startsWith('//')) {
    const rest = trimmed.slice(2);
    if (!rest || /^[\s/?#]/.test(rest)) return '';
    return `https://${rest}`;
  }
  return `https://${trimmed}`;
}

/**
 * 归一化服务端或应用根地址（如 `https://tab.example.com/sub/` -> `https://tab.example.com/sub`），
 * 拒绝任何非 HTTP(S) 协议、内嵌凭据或非法主机，纯 ES2022 零 DOM `URL` 依赖。
 */
export function normalizeBaseUrl(raw: string): string | null {
  const candidate = normalizeHttpUrl(raw);
  if (!candidate) return null;
  const match = /^(https?):\/\/([^/?#\s]+)([^?#\s]*)/i.exec(candidate);
  if (!match) return null;
  const scheme = match[1]!.toLowerCase();
  const authority = match[2]!;
  if (!authority || authority.includes('@')) return null;

  if (authority.startsWith('[')) {
    const closeIdx = authority.indexOf(']');
    if (closeIdx <= 1) return null;
    const portRest = authority.slice(closeIdx + 1);
    if (portRest && !/^:\d{1,5}$/.test(portRest)) return null;
  } else {
    const colonParts = authority.split(':');
    if (colonParts.length > 2 || !colonParts[0]) return null;
    if (colonParts[1] !== undefined && !/^\d{1,5}$/.test(colonParts[1])) return null;
  }

  const pathname = (match[3] || '').replace(/\/+$/, '');
  return `${scheme}://${authority.toLowerCase()}${pathname}`;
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

export function extractHostname(url: string): string {
  const normalized = normalizeHttpUrl(url);
  const match = HTTP_URL_PARTS_RE.exec(normalized);
  if (!match) {
    return '';
  }
  let host = match[2]!.toLowerCase();
  const atIdx = host.lastIndexOf('@');
  if (atIdx !== -1) {
    host = host.slice(atIdx + 1);
  }
  if (host.startsWith('[')) {
    const endBracket = host.indexOf(']');
    return endBracket !== -1 ? host.slice(0, endBracket + 1) : host;
  }
  const colonIdx = host.indexOf(':');
  return colonIdx !== -1 ? host.slice(0, colonIdx) : host;
}

/**
 * 提取短域名显示文本：`host`（含非默认端口）+ 非根 `pathname`，去除协议、查询串与哈希。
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
 * FNV-1a 32 位确定性字符串哈希
 */
export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * 从 URL 提取可读默认站点标题（纯 ES2022，无 `new URL` 依赖）
 */
export function deriveTitleFromUrl(raw: string): string {
  const host = extractHostname(raw).replace(/^\[|\]$/g, '').replace(/^www\./, '');
  if (!host) {
    return raw.trim().slice(0, 12) || 'Site';
  }
  const first = host.split('.')[0] || host;
  return first.charAt(0).toUpperCase() + first.slice(1);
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
 * 推导 L4 确定性首字徽章文本与强调色（Web 与 Extension 统一算法）
 */
export function deriveDeterministicBadge(urlOrTitle: string): {
  letters: string;
  accentColor: string;
} {
  const clean = urlOrTitle.trim();
  const looksLikeUrl = /^https?:\/\//i.test(clean);
  const base = looksLikeUrl ? deriveTitleFromUrl(clean) : clean;
  const letters = deriveFallbackLetters(looksLikeUrl ? '' : clean, looksLikeUrl ? clean : '');
  const accentColor =
    ACCENT_COLOR_PALETTE[hashString(base || 'ktab') % ACCENT_COLOR_PALETTE.length]!;
  return { letters, accentColor };
}

/**
 * 单遍解码常见 HTML 命名实体与十进制/十六进制数字字符实体（避免二次反转义），并压缩空白字符。
 */
export function decodeHtmlEntities(input: string): string {
  if (!input) {
    return '';
  }
  return input
    .replace(
      /&(?:#x([0-9a-fA-F]+)|#(\d+)|([a-zA-Z]+));/g,
      (raw, hex?: string, dec?: string, name?: string) => {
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
      }
    )
    .replace(/\s+/g, ' ')
    .trim();
}
