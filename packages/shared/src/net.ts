import { normalizeHttpUrl } from './url.js';

/**
 * 纯 ES2022 URL 解析、私网/内网主机识别与 SSRF 公网地址校验（零 DOM `new URL` 依赖）
 */
export interface ParsedHttpUrl {
  href: string;
  protocol: 'http:' | 'https:';
  hostname: string;
  port: string;
  pathname: string;
  search: string;
  origin: string;
}

export function parseHttpUrl(rawUrl: string): ParsedHttpUrl | null {
  const trimmed = rawUrl.trim();
  const match = /^(https?):\/\/([^/?#\s]+)(\/[^?#\s]*)?(\?[^#\s]*)?(#.*)?$/i.exec(trimmed);
  if (!match) return null;

  const protocol = (match[1]!.toLowerCase() + ':') as 'http:' | 'https:';
  const authority = match[2]!;
  // 拒绝内嵌凭据 user:pass@host，消除 URL 解析歧义绕过 SSRF
  if (authority.includes('@')) {
    return null;
  }

  let hostname = '';
  let port = '';
  if (authority.startsWith('[')) {
    const closeIdx = authority.indexOf(']');
    if (closeIdx <= 1) return null;
    hostname = authority.slice(1, closeIdx).toLowerCase();
    const rest = authority.slice(closeIdx + 1);
    if (rest && !/^:\d{1,5}$/.test(rest)) return null;
    port = rest ? rest.slice(1) : '';
  } else {
    const parts = authority.split(':');
    if (parts.length > 2) return null;
    hostname = (parts[0] || '').toLowerCase();
    port = parts[1] || '';
    if (port && !/^\d{1,5}$/.test(port)) return null;
  }

  if (!hostname) return null;
  if (port) {
    const portNum = Number(port);
    if (portNum < 1 || portNum > 65535) return null;
  }

  const pathname = match[3] || '/';
  const search = match[4] || '';
  const origin =
    protocol +
    '//' +
    (hostname.includes(':') ? `[${hostname}]` : hostname) +
    (port ? `:${port}` : '');

  return {
    href: origin + pathname + search,
    protocol,
    hostname,
    port,
    pathname,
    search,
    origin,
  };
}

export function parseIpv4Octets(
  host: string
): [number, number, number, number] | null {
  if (/^\d+$/.test(host)) {
    const num = Number(host);
    if (!Number.isFinite(num) || num < 0 || num > 0xffffffff) return null;
    return [
      (num >>> 24) & 0xff,
      (num >>> 16) & 0xff,
      (num >>> 8) & 0xff,
      num & 0xff,
    ];
  }
  if (/^0x[0-9a-f]+$/i.test(host)) {
    const num = Number.parseInt(host, 16);
    if (!Number.isFinite(num) || num < 0 || num > 0xffffffff) return null;
    return [
      (num >>> 24) & 0xff,
      (num >>> 16) & 0xff,
      (num >>> 8) & 0xff,
      num & 0xff,
    ];
  }

  const parts = host.split('.');
  if (parts.length < 2 || parts.length > 4) return null;
  const nums: number[] = [];
  for (const p of parts) {
    if (!p) return null;
    let val = Number.NaN;
    if (/^0x[0-9a-f]+$/i.test(p)) {
      val = Number.parseInt(p, 16);
    } else if (/^0[0-7]+$/.test(p)) {
      val = Number.parseInt(p, 8);
    } else if (/^\d+$/.test(p)) {
      val = Number.parseInt(p, 10);
    } else {
      return null;
    }
    if (!Number.isFinite(val) || val < 0) return null;
    nums.push(val);
  }

  if (nums.length === 4) {
    if (nums.some((n) => n > 255)) return null;
    return [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
  }
  if (nums.length === 2) {
    if (nums[0]! > 255 || nums[1]! > 0xffffff) return null;
    return [
      nums[0]!,
      (nums[1]! >>> 16) & 0xff,
      (nums[1]! >>> 8) & 0xff,
      nums[1]! & 0xff,
    ];
  }
  if (nums.length === 3) {
    if (nums[0]! > 255 || nums[1]! > 255 || nums[2]! > 0xffff) return null;
    return [nums[0]!, nums[1]!, (nums[2]! >>> 8) & 0xff, nums[2]! & 0xff];
  }
  return null;
}

export function isBlockedIpv4(octets: readonly [number, number, number, number]): boolean {
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 Tailscale / CGNAT
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 Link-Local / Cloud Metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0) return true; // 192.0.0.0/24, 192.0.2.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // Multicast & Reserved
  return false;
}

/**
 * 将任意合法 IPv6 字面量（含 `::` 压缩及末尾内嵌 IPv4 如 `::ffff:127.0.0.1`）解析为 8 个 16-bit 整数；
 * 非法格式返回 null。
 */
export function parseIpv6Words(rawHost: string): Uint16Array | null {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0] ?? '';
  if (!host || !host.includes(':')) return null;

  const doubleColonParts = host.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(':');
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]!;
      if (!tok) return null;
      if (tok.includes('.')) {
        if (i !== tokens.length - 1) return null;
        const v4 = parseIpv4Octets(tok);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
        out.push(Number.parseInt(tok, 16));
      }
    }
    return out;
  };

  const left = parseSide(doubleColonParts[0]!);
  if (!left) return null;

  if (doubleColonParts.length === 1) {
    if (left.length !== 8) return null;
    return Uint16Array.from(left);
  }

  const right = parseSide(doubleColonParts[1]!);
  if (!right) return null;
  const zeroCount = 8 - left.length - right.length;
  if (zeroCount < 1) return null;

  const words = new Uint16Array(8);
  for (let i = 0; i < left.length; i++) words[i] = left[i]!;
  for (let i = 0; i < right.length; i++) words[left.length + zeroCount + i] = right[i]!;
  return words;
}

export function isBlockedIpv6(rawHost: string): boolean {
  const words = parseIpv6Words(rawHost);
  if (!words) {
    // 无法正常解析的疑似 IPv6 地址一律按不安全阻断
    return true;
  }
  const w0 = words[0]!;
  const w1 = words[1]!;
  const w2 = words[2]!;

  // RFC 4291: 公网 Global Unicast IPv6 仅分配在 2000::/3 (2000:: ~ 3fff::)；
  // 其余所有前缀（::/128, ::1, ::ffff:0:0/96, 0000::/8 保留段如 fd0::1, 64:ff9b::/96 NAT64,
  // 100::/64 丢弃段, fc00::/7 ULA 如 fd12::1, fe80::/10 Link-Local 如 febf::1, ff00::/8 组播）一律阻断
  if ((w0 & 0xe000) !== 0x2000) {
    return true;
  }

  if (w0 === 0x2001 && w1 === 0x0db8) return true; // 2001:db8::/32 Documentation
  if (w0 === 0x2001 && w1 === 0x0000) return true; // 2001:0000::/32 Teredo
  if (w0 === 0x2002) {
    // 2002::/16 6to4 内嵌 IPv4 校验
    return isBlockedIpv4([
      (w1 >>> 8) & 0xff,
      w1 & 0xff,
      (w2 >>> 8) & 0xff,
      w2 & 0xff,
    ]);
  }
  return false;
}

/**
 * 严格校验公网可抓取 URL（供服务端 / CF Worker SSRF 拦截复用）
 */
export function validateSafePublicUrl(
  rawUrl: string
): { ok: true; parsed: ParsedHttpUrl } | { ok: false; reason: string } {
  const parsed = parseHttpUrl(rawUrl);
  if (!parsed) {
    return { ok: false, reason: '仅允许有效的 http:// 或 https:// 地址' };
  }
  const host = parsed.hostname.replace(/\.+$/, '');

  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.lan') ||
    host.endsWith('.home.arpa') ||
    host === 'ip6-localhost' ||
    host === 'ip6-loopback'
  ) {
    return { ok: false, reason: '禁止抓取本机或局域网域名' };
  }

  if (host.includes(':')) {
    if (isBlockedIpv6(host)) {
      return { ok: false, reason: '禁止抓取私有或回环 IPv6 地址' };
    }
    return { ok: true, parsed };
  }

  const ipv4 = parseIpv4Octets(host);
  if (ipv4) {
    if (isBlockedIpv4(ipv4)) {
      return { ok: false, reason: '禁止抓取私有、回环或链路本地 IP 地址' };
    }
    return { ok: true, parsed };
  }

  if (!host.includes('.')) {
    return { ok: false, reason: '禁止抓取无公网后缀的内网主机名' };
  }

  return { ok: true, parsed };
}

/**
 * 判断输入 URL 是否属于内网/私网/回环/Tailscale 组网地址（Web 端用于直接跳过云端 L3 抓取）
 */
export function isPrivateOrIntranetUrl(raw: string): boolean {
  const normalized = normalizeHttpUrl(raw);
  if (!normalized) return false;
  return !validateSafePublicUrl(normalized).ok;
}

export function resolveRelativeHttpUrl(base: ParsedHttpUrl, ref: string): string {
  const raw = ref.trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return '';
  if (raw.startsWith('//')) return `${base.protocol}${raw}`;
  if (raw.startsWith('/')) return `${base.origin}${raw}`;
  const dir = base.pathname.replace(/\/[^/]*$/, '/');
  return `${base.origin}${dir}${raw}`;
}
