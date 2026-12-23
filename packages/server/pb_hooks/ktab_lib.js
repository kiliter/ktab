// ktab PocketBase JSVM 共享工具库（纯 ES6，兼容 Goja JSVM 与 Node.js）
// 注意：文件名不以 .pb.js 结尾，仅供 main.pb.js 内通过 require(__hooks + "/ktab_lib.js") 加载。
"use strict";

const BASE64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/**
 * 已知 WebAuthn AAGUID -> 人类可读提供方名称映射表
 * 覆盖 Bitwarden、iCloud Keychain、Chrome/Google Password Manager、1Password、Windows Hello、YubiKey 等主流认证器
 */
const AAGUID_PROVIDERS = {
  "d548826e-79b4-db40-a3d8-11116f7e8349": "Bitwarden",
  "fbfc3007-154e-4ecc-8c0b-6e020557d7bd": "iCloud Keychain",
  "dd4ec289-e01d-41c9-bb89-70fa845d4bf2": "iCloud Keychain",
  "adce0002-35bc-c60a-648b-0b25f1f05503": "Chrome on macOS (Touch ID)",
  "ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4": "Google Password Manager (Chrome)",
  "bada5566-a7aa-401f-bd96-45619a55120d": "1Password",
  "08987058-cadc-4b81-b6e1-30de50dcbe96": "Windows Hello",
  "9ddd1817-af5a-4672-a2b9-3e3dd95000a9": "Windows Hello",
  "6028b017-b1d4-4c02-b4b3-afcdafc96bb2": "Windows Hello",
  "b93fd961-f2e6-462f-b122-82002247de78": "Android Passkey",
  "531126d6-e717-415c-9320-3d9aa6981239": "Dashlane",
  "95742c24-2735-44d6-b388-79928f1a33f1": "Proton Pass",
  "53414d53-554e-4700-0000-000000000000": "Samsung Pass",
  "a5f00816-a2b4-4399-825a-1335f3905121": "KeePassXC",
  "2fc0579f-8113-47ea-b116-bb5a8db9202a": "YubiKey 5 Series",
  "cb69481e-8ff7-4039-93ec-0a2729a154a8": "YubiKey 5 FIPS",
  "d8522d9f-575b-4866-88a9-ba99fa02f35b": "YubiKey Bio",
  "f8a011f3-8c0a-4d15-8006-17111f9edc7d": "YubiKey Security Key",
  "c5ef55ff-ad9a-4b9f-b580-adebafe026d0": "YubiKey 5Ci",
  "ee882879-721c-4913-9775-3dfcce97072a": "YubiKey 5 NFC",
  "73bb0cd4-e502-49b8-9c6f-b59445bf720b": "YubiKey 5",
  "00000000-0000-0000-0000-000000000000": "Passkey Authenticator",
};

// ============================================================================
// UTF-8 / Base64 / Base64URL / Base32 编解码（纯 JS，不依赖 Node Buffer / atob）
// ============================================================================

function utf8ToBytes(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const low = str.charCodeAt(++i);
      code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return bytes;
}

function bytesToUtf8(bytes) {
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++] & 0xff;
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
      const b1 = bytes[i++] & 0x3f;
      out += String.fromCharCode(((b0 & 0x1f) << 6) | b1);
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++] & 0x3f;
      const b2 = bytes[i++] & 0x3f;
      out += String.fromCharCode(((b0 & 0x0f) << 12) | (b1 << 6) | b2);
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b1 = bytes[i++] & 0x3f;
      const b2 = bytes[i++] & 0x3f;
      const b3 = bytes[i++] & 0x3f;
      const cp = ((b0 & 0x07) << 18) | (b1 << 12) | (b2 << 6) | b3;
      const offset = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
    }
  }
  return out;
}

function bytesToBase64(bytes) {
  let out = "";
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i] & 0xff;
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] & 0xff : 0;
    const b2 = has2 ? bytes[i + 2] & 0xff : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triplet >> 18) & 0x3f];
    out += BASE64_CHARS[(triplet >> 12) & 0x3f];
    out += has1 ? BASE64_CHARS[(triplet >> 6) & 0x3f] : "=";
    out += has2 ? BASE64_CHARS[triplet & 0x3f] : "=";
  }
  return out;
}

function base64UrlEncodeBytes(bytes) {
  return bytesToBase64(bytes)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlEncodeUtf8(str) {
  return base64UrlEncodeBytes(utf8ToBytes(String(str || "")));
}

function base64UrlDecodeToBytes(input) {
  if (!input || typeof input !== "string") return [];
  const normalized = input
    .trim()
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .replace(/[^A-Za-z0-9+/=]/g, "");
  const clean = normalized.replace(/=+$/, "");
  const out = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const val = BASE64_CHARS.indexOf(clean[i]);
    if (val < 0) continue;
    buffer = (buffer << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return out;
}

function base64UrlDecodeToUtf8(input) {
  return bytesToUtf8(base64UrlDecodeToBytes(input));
}

function bytesToBase32(bytes) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | (bytes[i] & 0xff);
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32ToBytes(secret) {
  const clean = String(secret || "")
    .toUpperCase()
    .replace(/[\s=-]+/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >>> bits) & 0xff);
    }
  }
  return out;
}

// ============================================================================
// RFC 6238 TOTP (纯 JS SHA-1 + HMAC-SHA1)
// ============================================================================

function rol32(val, shift) {
  return ((val << shift) | (val >>> (32 - shift))) >>> 0;
}

function sha1Bytes(inputBytes) {
  const msg = inputBytes.slice();
  const bitLen = msg.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) {
    msg.push(0);
  }
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  msg.push(
    (hi >>> 24) & 0xff,
    (hi >>> 16) & 0xff,
    (hi >>> 8) & 0xff,
    hi & 0xff,
    (lo >>> 24) & 0xff,
    (lo >>> 16) & 0xff,
    (lo >>> 8) & 0xff,
    lo & 0xff
  );

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  const w = new Array(80);
  for (let chunk = 0; chunk < msg.length; chunk += 64) {
    for (let i = 0; i < 16; i++) {
      const idx = chunk + i * 4;
      w[i] =
        ((msg[idx] << 24) |
          (msg[idx + 1] << 16) |
          (msg[idx + 2] << 8) |
          msg[idx + 3]) >>>
        0;
    }
    for (let i = 16; i < 80; i++) {
      w[i] = rol32(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f = 0;
      let k = 0;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (rol32(a, 5) + f + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = rol32(b, 30);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const out = [];
  const hs = [h0, h1, h2, h3, h4];
  for (let i = 0; i < hs.length; i++) {
    out.push(
      (hs[i] >>> 24) & 0xff,
      (hs[i] >>> 16) & 0xff,
      (hs[i] >>> 8) & 0xff,
      hs[i] & 0xff
    );
  }
  return out;
}

function hmacSha1Bytes(keyBytes, messageBytes) {
  const blockSize = 64;
  let key = keyBytes.slice();
  if (key.length > blockSize) {
    key = sha1Bytes(key);
  }
  while (key.length < blockSize) {
    key.push(0);
  }

  const oKeyPad = new Array(blockSize);
  const iKeyPad = new Array(blockSize);
  for (let i = 0; i < blockSize; i++) {
    oKeyPad[i] = key[i] ^ 0x5c;
    iKeyPad[i] = key[i] ^ 0x36;
  }

  const innerHash = sha1Bytes(iKeyPad.concat(messageBytes));
  return sha1Bytes(oKeyPad.concat(innerHash));
}

function generateTotpCode(secretBase32, timestampMs, stepSeconds, digits) {
  const step = stepSeconds || 30;
  const len = digits || 6;
  const key = base32ToBytes(secretBase32);
  if (key.length === 0) return "";
  const counter = Math.floor((timestampMs || Date.now()) / 1000 / step);
  const counterBytes = [
    0,
    0,
    0,
    0,
    (counter >>> 24) & 0xff,
    (counter >>> 16) & 0xff,
    (counter >>> 8) & 0xff,
    counter & 0xff,
  ];
  const digest = hmacSha1Bytes(key, counterBytes);
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  const mod = Math.pow(10, len);
  const code = String(binary % mod);
  return code.length >= len ? code : "0".repeat(len - code.length) + code;
}

function constantTimeEqual(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function verifyTotpCode(secretBase32, code, timestampMs, windowSteps) {
  const normalized = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return false;
  const now = timestampMs || Date.now();
  const win = typeof windowSteps === "number" ? windowSteps : 1;
  for (let delta = -win; delta <= win; delta++) {
    const candidate = generateTotpCode(secretBase32, now + delta * 30000, 30, 6);
    if (candidate && constantTimeEqual(candidate, normalized)) {
      return true;
    }
  }
  return false;
}

function generateTotpSecretFromRandomString(randomStr) {
  // 使用 PB $security.randomString 生成的高熵字节编码为 32 位 Base32 密钥（160 bit）
  const bytes = utf8ToBytes(randomStr).slice(0, 20);
  while (bytes.length < 20) {
    bytes.push((bytes.length * 37 + 13) & 0xff);
  }
  return bytesToBase32(bytes);
}

// ============================================================================
// 严格 SSRF 防护与纯 JS URL 解析器
// ============================================================================

function parseHttpUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  const match = trimmed.match(
    /^(https?):\/\/([^/?#]+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/i
  );
  if (!match) return null;

  const protocol = match[1].toLowerCase() + ":";
  const authority = match[2];
  if (authority.indexOf("@") !== -1) {
    // 拒绝内嵌凭据 user:pass@host，防止解析歧义绕过 SSRF
    return null;
  }

  let hostname = "";
  let port = "";
  if (authority.startsWith("[")) {
    const closeIdx = authority.indexOf("]");
    if (closeIdx === -1) return null;
    hostname = authority.slice(1, closeIdx).toLowerCase();
    const rest = authority.slice(closeIdx + 1);
    if (rest && !/^:\d{1,5}$/.test(rest)) return null;
    port = rest ? rest.slice(1) : "";
  } else {
    const parts = authority.split(":");
    if (parts.length > 2) return null;
    hostname = parts[0].toLowerCase();
    port = parts[1] || "";
    if (port && !/^\d{1,5}$/.test(port)) return null;
  }

  if (!hostname) return null;
  const pathname = match[3] || "/";
  const search = match[4] || "";
  const origin =
    protocol +
    "//" +
    (hostname.indexOf(":") !== -1 ? "[" + hostname + "]" : hostname) +
    (port ? ":" + port : "");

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

function parseIpv4Octets(host) {
  // 识别纯十进制整数 IP（如 2130706433）或十六进制 IP（如 0x7f000001）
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
    const num = parseInt(host, 16);
    if (!Number.isFinite(num) || num < 0 || num > 0xffffffff) return null;
    return [
      (num >>> 24) & 0xff,
      (num >>> 16) & 0xff,
      (num >>> 8) & 0xff,
      num & 0xff,
    ];
  }

  const parts = host.split(".");
  if (parts.length < 2 || parts.length > 4) return null;
  const nums = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p) return null;
    let val = NaN;
    if (/^0x[0-9a-f]+$/i.test(p)) {
      val = parseInt(p, 16);
    } else if (/^0[0-7]+$/.test(p)) {
      val = parseInt(p, 8);
    } else if (/^\d+$/.test(p)) {
      val = parseInt(p, 10);
    } else {
      return null;
    }
    if (!Number.isFinite(val) || val < 0) return null;
    nums.push(val);
  }

  // 支持标准 4 段与传统短格式（如 127.1）
  if (nums.length === 4) {
    if (nums.some((n) => n > 255)) return null;
    return nums;
  }
  if (nums.length === 2) {
    if (nums[0] > 255 || nums[1] > 0xffffff) return null;
    return [nums[0], (nums[1] >>> 16) & 0xff, (nums[1] >>> 8) & 0xff, nums[1] & 0xff];
  }
  if (nums.length === 3) {
    if (nums[0] > 255 || nums[1] > 255 || nums[2] > 0xffff) return null;
    return [nums[0], nums[1], (nums[2] >>> 8) & 0xff, nums[2] & 0xff];
  }
  return null;
}

function isBlockedIpv4(octets) {
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0) return true; // 192.0.0.0/24, 192.0.2.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // Multicast & Reserved
  return false;
}

function isBlockedIpv6(host) {
  const h = host.toLowerCase();
  if (h === "::1" || h === "::" || h === "0:0:0:0:0:0:0:1" || h === "0:0:0:0:0:0:0:0") {
    return true;
  }
  // fc00::/7 (Unique Local Address: fc00..fdff)
  if (/^f[cd][0-9a-f]{2}:/.test(h) || /^f[cd][0-9a-f]{2}$/.test(h)) {
    return true;
  }
  // fe80::/10 (Link-local) & ff00::/8 (Multicast)
  if (/^fe[89ab][0-9a-f]:/.test(h) || /^ff[0-9a-f]{2}:/.test(h)) {
    return true;
  }
  // IPv4-mapped IPv6 (::ffff:127.0.0.1 等) 一律拦截，避免绕过 IPv4 黑名单
  if (h.indexOf("::ffff:") !== -1 || h.indexOf("0:0:0:0:0:ffff:") !== -1) {
    return true;
  }
  return false;
}

function validateSafeUrl(rawUrl) {
  const parsed = parseHttpUrl(rawUrl);
  if (!parsed) {
    return { ok: false, reason: "仅允许有效的 http:// 或 https:// 地址" };
  }
  const host = parsed.hostname.replace(/\.+$/, "");

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host === "ip6-localhost" ||
    host === "ip6-loopback"
  ) {
    return { ok: false, reason: "禁止抓取本机或局域网域名" };
  }

  if (host.indexOf(":") !== -1) {
    if (isBlockedIpv6(host)) {
      return { ok: false, reason: "禁止抓取私有或回环 IPv6 地址" };
    }
    return { ok: true, parsed };
  }

  const ipv4 = parseIpv4Octets(host);
  if (ipv4) {
    if (isBlockedIpv4(ipv4)) {
      return { ok: false, reason: "禁止抓取私有、回环或链路本地 IP 地址" };
    }
    return { ok: true, parsed };
  }

  // 要求公网域名至少包含一个点号（拒绝单标签内网主机名如 http://nas 或 http://redis）
  if (host.indexOf(".") === -1) {
    return { ok: false, reason: "禁止抓取无公网后缀的内网主机名" };
  }

  return { ok: true, parsed };
}

function resolveRelativeUrl(baseParsed, ref) {
  const raw = String(ref || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("//")) return baseParsed.protocol + raw;
  if (raw.startsWith("/")) return baseParsed.origin + raw;
  const dir = baseParsed.pathname.replace(/\/[^/]*$/, "/");
  return baseParsed.origin + dir + raw;
}

// ============================================================================
// HTML 标题与最佳 Favicon 提取
// ============================================================================

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function parseTagAttributes(tagStr) {
  const attrs = {};
  const attrRe = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m;
  while ((m = attrRe.exec(tagStr)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] || "";
    attrs[key] = val;
  }
  return attrs;
}

function scoreIconCandidate(rel, type, sizes, href) {
  const lowerRel = (rel || "").toLowerCase();
  const lowerType = (type || "").toLowerCase();
  const lowerHref = (href || "").toLowerCase();
  let score = 10;

  if (lowerType.indexOf("svg") !== -1 || /\.svg(\?|$)/i.test(lowerHref)) {
    score += 95;
  }
  if (lowerRel.indexOf("apple-touch-icon") !== -1) {
    score += 80;
  } else if (lowerRel.indexOf("icon") !== -1) {
    score += 50;
  }

  const sizeMatch = String(sizes || "").match(/(\d+)\s*x\s*(\d+)/i);
  if (sizeMatch) {
    const dim = parseInt(sizeMatch[1], 10);
    if (dim >= 120 && dim <= 256) score += 35;
    else if (dim >= 64) score += 25;
    else if (dim >= 32) score += 12;
  }

  if (/\.png(\?|$)/i.test(lowerHref) || lowerType.indexOf("png") !== -1) {
    score += 15;
  } else if (/\.webp(\?|$)/i.test(lowerHref) || lowerType.indexOf("webp") !== -1) {
    score += 18;
  } else if (/\.ico(\?|$)/i.test(lowerHref)) {
    score += 4;
  }

  return score;
}

function extractHtmlMeta(html, baseParsed) {
  const snippet = String(html || "").slice(0, 200000);
  let title = "";

  const titleMatch = snippet.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch && titleMatch[1]) {
    title = decodeHtmlEntities(titleMatch[1]);
  }

  if (!title) {
    const metaRe = /<meta\b[^>]*>/gi;
    let mm;
    while ((mm = metaRe.exec(snippet)) !== null) {
      const attrs = parseTagAttributes(mm[0]);
      const prop = (attrs.property || attrs.name || "").toLowerCase();
      if ((prop === "og:title" || prop === "twitter:title") && attrs.content) {
        title = decodeHtmlEntities(attrs.content);
        break;
      }
    }
  }

  const candidates = [];
  const linkRe = /<link\b[^>]*>/gi;
  let lm;
  while ((lm = linkRe.exec(snippet)) !== null) {
    const attrs = parseTagAttributes(lm[0]);
    const rel = (attrs.rel || "").toLowerCase();
    if (!attrs.href) continue;
    if (
      rel.indexOf("icon") !== -1 ||
      rel.indexOf("apple-touch-icon") !== -1
    ) {
      const resolved = resolveRelativeUrl(baseParsed, attrs.href);
      if (resolved) {
        candidates.push({
          url: resolved,
          score: scoreIconCandidate(rel, attrs.type, attrs.sizes, attrs.href),
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const iconUrl =
    candidates.length > 0
      ? candidates[0].url
      : baseParsed.origin + "/favicon.ico";

  return {
    title: title || baseParsed.hostname,
    iconUrl,
  };
}

// ============================================================================
// WebAuthn AuthenticatorData / CBOR Attestation 解析与 AAGUID 识别
// ============================================================================

function formatUuidFromBytes(bytes, offset) {
  const hex = [];
  for (let i = 0; i < 16; i++) {
    const v = (bytes[offset + i] || 0) & 0xff;
    hex.push((v < 16 ? "0" : "") + v.toString(16));
  }
  return (
    hex.slice(0, 4).join("") +
    "-" +
    hex.slice(4, 6).join("") +
    "-" +
    hex.slice(6, 8).join("") +
    "-" +
    hex.slice(8, 10).join("") +
    "-" +
    hex.slice(10, 16).join("")
  ).toLowerCase();
}

function decodeCborValue(bytes, offset) {
  if (offset >= bytes.length) return { value: null, next: offset };
  const initial = bytes[offset++];
  const major = initial >> 5;
  const additional = initial & 0x1f;

  let length = additional;
  if (additional === 24) {
    length = bytes[offset++];
  } else if (additional === 25) {
    length = (bytes[offset] << 8) | bytes[offset + 1];
    offset += 2;
  } else if (additional === 26) {
    length =
      ((bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3]) >>>
      0;
    offset += 4;
  }

  if (major === 0) {
    return { value: length, next: offset };
  }
  if (major === 1) {
    return { value: -1 - length, next: offset };
  }
  if (major === 2) {
    const slice = bytes.slice(offset, offset + length);
    return { value: slice, next: offset + length };
  }
  if (major === 3) {
    const slice = bytes.slice(offset, offset + length);
    return { value: bytesToUtf8(slice), next: offset + length };
  }
  if (major === 4) {
    const arr = [];
    for (let i = 0; i < length; i++) {
      const item = decodeCborValue(bytes, offset);
      arr.push(item.value);
      offset = item.next;
    }
    return { value: arr, next: offset };
  }
  if (major === 5) {
    const map = {};
    for (let i = 0; i < length; i++) {
      const k = decodeCborValue(bytes, offset);
      offset = k.next;
      const v = decodeCborValue(bytes, offset);
      offset = v.next;
      map[String(k.value)] = v.value;
    }
    return { value: map, next: offset };
  }
  return { value: null, next: offset };
}

function parseAuthenticatorData(authDataBytes) {
  if (!authDataBytes || authDataBytes.length < 37) {
    return null;
  }
  const flags = authDataBytes[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  const hasAttestedCred = (flags & 0x40) !== 0;
  const counter =
    ((authDataBytes[33] << 24) |
      (authDataBytes[34] << 16) |
      (authDataBytes[35] << 8) |
      authDataBytes[36]) >>>
    0;

  let aaguid = "";
  let credentialId = "";
  let cosePublicKeyB64Url = "";

  if (hasAttestedCred && authDataBytes.length >= 55) {
    aaguid = formatUuidFromBytes(authDataBytes, 37);
    const credIdLen = (authDataBytes[53] << 8) | authDataBytes[54];
    const credStart = 55;
    const credEnd = credStart + credIdLen;
    if (credEnd <= authDataBytes.length) {
      credentialId = base64UrlEncodeBytes(authDataBytes.slice(credStart, credEnd));
      if (credEnd < authDataBytes.length) {
        cosePublicKeyB64Url = base64UrlEncodeBytes(authDataBytes.slice(credEnd));
      }
    }
  }

  return {
    flags,
    userPresent,
    userVerified,
    hasAttestedCred,
    counter,
    aaguid,
    credentialId,
    cosePublicKeyB64Url,
  };
}

function parseAttestationObject(attestationObjectB64Url) {
  const raw = base64UrlDecodeToBytes(attestationObjectB64Url);
  if (!raw.length) return null;
  const decoded = decodeCborValue(raw, 0);
  if (!decoded || !decoded.value || typeof decoded.value !== "object") {
    return null;
  }
  const authData = decoded.value.authData;
  if (!Array.isArray(authData)) return null;
  return parseAuthenticatorData(authData);
}

function resolveProviderName(aaguid, userAgent) {
  const key = String(aaguid || "").trim().toLowerCase();
  if (key && AAGUID_PROVIDERS[key] && key !== "00000000-0000-0000-0000-000000000000") {
    return AAGUID_PROVIDERS[key];
  }
  const ua = String(userAgent || "");
  if (/Macintosh|Mac OS X/i.test(ua)) return "macOS Passkey / Touch ID";
  if (/iPhone|iPad/i.test(ua)) return "iOS Passkey / Face ID";
  if (/Windows/i.test(ua)) return "Windows Hello / Passkey";
  if (/Android/i.test(ua)) return "Android Passkey";
  return AAGUID_PROVIDERS["00000000-0000-0000-0000-000000000000"];
}

module.exports = {
  AAGUID_PROVIDERS,
  utf8ToBytes,
  bytesToUtf8,
  bytesToBase64,
  base64UrlEncodeBytes,
  base64UrlEncodeUtf8,
  base64UrlDecodeToBytes,
  base64UrlDecodeToUtf8,
  bytesToBase32,
  base32ToBytes,
  sha1Bytes,
  hmacSha1Bytes,
  generateTotpCode,
  verifyTotpCode,
  generateTotpSecretFromRandomString,
  constantTimeEqual,
  parseHttpUrl,
  validateSafeUrl,
  resolveRelativeUrl,
  extractHtmlMeta,
  parseAuthenticatorData,
  parseAttestationObject,
  resolveProviderName,
};
