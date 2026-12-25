// ktab PocketBase JSVM 共享工具库（纯 ES6，兼容 Goja JSVM 与 Node.js）
// 注意：文件名不以 .pb.js 结尾，仅供 main.pb.js 及各处理器通过 require(__hooks + "/ktab_lib.js") 加载。
"use strict";

const BASE64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

// O(1) ASCII 查表解码，消除 256KB 载荷在 Goja 中的 O(64*N) indexOf 扫描
const BASE64_LOOKUP = new Array(128);
for (let i = 0; i < 128; i++) BASE64_LOOKUP[i] = -1;
for (let i = 0; i < BASE64_CHARS.length; i++) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}
BASE64_LOOKUP["-".charCodeAt(0)] = 62;
BASE64_LOOKUP["_".charCodeAt(0)] = 63;

/**
 * 已知 WebAuthn AAGUID -> 人类可读提供方名称映射表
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
// 跨 Hook 公共请求/响应/鉴权与有界 Store 辅助函数
// ============================================================================

function jsonError(e, status, msg, extra) {
  const payload = Object.assign({ error: msg, message: msg }, extra || {});
  return e.json(status, payload);
}

function readBody(e) {
  return (e && e.requestInfo && e.requestInfo().body) || {};
}

function requireAdmin(e, forbiddenMsg) {
  if (!e || !e.auth) {
    jsonError(e, 401, "请先登录账号");
    return false;
  }
  if (String(e.auth.getString("role") || "").toLowerCase() !== "admin") {
    jsonError(e, 403, forbiddenMsg || "仅系统管理员可执行此操作");
    return false;
  }
  return true;
}

function findFirstOrNull(app, collection, field, value) {
  try {
    return app.findFirstRecordByData(collection, field, value);
  } catch (_) {
    return null;
  }
}

function trackBoundedStoreEntry(
  store,
  indexKey,
  entryPrefix,
  id,
  valueStr,
  expMs,
  nowMs,
  maxEntries
) {
  const limit = maxEntries || 256;
  let list = [];
  try {
    const raw = store.get(indexKey);
    if (raw) {
      const parsed = JSON.parse(String(raw));
      if (Array.isArray(parsed)) list = parsed;
    }
  } catch (_) {
    list = [];
  }

  const active = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || !item.id || typeof item.exp !== "number") continue;
    if (item.exp <= nowMs || item.id === id) {
      try {
        store.remove(entryPrefix + item.id);
      } catch (_) {}
      continue;
    }
    active.push(item);
  }

  while (active.length >= limit) {
    const oldest = active.shift();
    if (oldest && oldest.id) {
      try {
        store.remove(entryPrefix + oldest.id);
      } catch (_) {}
    }
  }

  store.set(entryPrefix + id, valueStr);
  active.push({ id, exp: expMs });
  store.set(indexKey, JSON.stringify(active));
}

// ============================================================================
// UTF-8 / Base64 / Base64URL / Base32 编解码（分块 join 优化，消除 += 内存拷贝）
// ============================================================================

function utf8ToBytes(str) {
  const s = String(str || "");
  const bytes = [];
  for (let i = 0; i < s.length; i++) {
    let code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < s.length) {
      const low = s.charCodeAt(++i);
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
  if (!bytes || !bytes.length) return "";
  const parts = [];
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++] & 0xff;
    if (b0 < 0x80) {
      parts.push(String.fromCharCode(b0));
    } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
      const b1 = bytes[i++] & 0x3f;
      parts.push(String.fromCharCode(((b0 & 0x1f) << 6) | b1));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++] & 0x3f;
      const b2 = bytes[i++] & 0x3f;
      parts.push(String.fromCharCode(((b0 & 0x0f) << 12) | (b1 << 6) | b2));
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b1 = bytes[i++] & 0x3f;
      const b2 = bytes[i++] & 0x3f;
      const b3 = bytes[i++] & 0x3f;
      const cp = ((b0 & 0x07) << 18) | (b1 << 12) | (b2 << 6) | b3;
      const offset = cp - 0x10000;
      parts.push(
        String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff))
      );
    }
  }
  return parts.join("");
}

function bytesToBase64(bytes) {
  const len = bytes ? bytes.length : 0;
  if (!len) return "";
  const chunks = [];
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i] & 0xff;
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] & 0xff : 0;
    const b2 = has2 ? bytes[i + 2] & 0xff : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    chunks.push(
      BASE64_CHARS[(triplet >> 18) & 0x3f],
      BASE64_CHARS[(triplet >> 12) & 0x3f],
      has1 ? BASE64_CHARS[(triplet >> 6) & 0x3f] : "=",
      has2 ? BASE64_CHARS[triplet & 0x3f] : "="
    );
  }
  return chunks.join("");
}

function base64EncodeUtf8(str) {
  return bytesToBase64(utf8ToBytes(str));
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
  const out = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code === 61 /* '=' */) break;
    if (code >= 128) continue;
    const val = BASE64_LOOKUP[code];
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
  const out = [];
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | (bytes[i] & 0xff);
    bits += 8;
    while (bits >= 5) {
      out.push(BASE32_ALPHABET[(value >>> (bits - 5)) & 31]);
      bits -= 5;
    }
  }
  if (bits > 0) {
    out.push(BASE32_ALPHABET[(value << (5 - bits)) & 31]);
  }
  return out.join("");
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
// SHA-1 / HMAC-SHA1 (RFC 6238 TOTP) & SHA-256 (WebAuthn rpIdHash 校验)
// ============================================================================

function rol32(val, shift) {
  return ((val << shift) | (val >>> (32 - shift))) >>> 0;
}

function ror32(val, shift) {
  return ((val >>> shift) | (val << (32 - shift))) >>> 0;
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

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256Bytes(inputBytes) {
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

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Array(64);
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
    for (let i = 16; i < 64; i++) {
      const s0 = ror32(w[i - 15], 7) ^ ror32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = ror32(w[i - 2], 17) ^ ror32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ror32(e, 6) ^ ror32(e, 11) ^ ror32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ror32(a, 2) ^ ror32(a, 13) ^ ror32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = [];
  const hs = [h0, h1, h2, h3, h4, h5, h6, h7];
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

function bytesToHex(bytes) {
  if (!bytes || !bytes.length) return "";
  const hex = new Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const v = bytes[i] & 0xff;
    hex[i] = (v < 16 ? "0" : "") + v.toString(16);
  }
  return hex.join("");
}

function sha256Hex(str) {
  return bytesToHex(sha256Bytes(utf8ToBytes(String(str || ""))));
}

const PB_ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
let pbIdSeq = 0;

/**
 * 生成合法的 15 位小写字母数字 PocketBase 记录 ID（/^[a-z0-9]{15}$/）
 * 采用 SHA-256 熵扩展 + 拒绝采样（byte < 252）消除 256 % 36 取模偏差
 */
function generatePbId(security) {
  const chars = [];
  let round = 0;
  while (chars.length < 15) {
    pbIdSeq = (pbIdSeq + 1) & 0x7fffffff;
    const seed =
      (security && typeof security.randomString === "function"
        ? security.randomString(32)
        : String(Math.random())) +
      ":" +
      Date.now() +
      ":" +
      pbIdSeq +
      ":" +
      round++;
    const digest = sha256Bytes(utf8ToBytes(seed));
    for (let i = 0; i < digest.length && chars.length < 15; i++) {
      const b = digest[i] & 0xff;
      if (b < 252) {
        chars.push(PB_ID_ALPHABET[b % 36]);
      }
    }
  }
  return chars.join("");
}

function isValidPbId(id) {
  return typeof id === "string" && /^[a-z0-9]{15}$/.test(id);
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

function constantTimeEqualBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= (a[i] & 0xff) ^ (b[i] & 0xff);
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
  const bytes = utf8ToBytes(randomStr).slice(0, 20);
  while (bytes.length < 20) {
    bytes.push((bytes.length * 37 + 13) & 0xff);
  }
  return bytesToBase32(bytes);
}

// ============================================================================
// 严格 SSRF 防护（含 8×16-bit 标准展开 IPv6 位掩码校验）与纯 JS URL 解析器
// ============================================================================

function parseHttpUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  const match = trimmed.match(
    /^(https?):\/\/([^/?#\s]+)(\/[^?#\s]*)?(\?[^#\s]*)?(#.*)?$/i
  );
  if (!match) return null;

  const protocol = match[1].toLowerCase() + ":";
  const authority = match[2];
  if (authority.indexOf("@") !== -1) {
    return null;
  }

  let hostname = "";
  let port = "";
  if (authority.startsWith("[")) {
    const closeIdx = authority.indexOf("]");
    if (closeIdx <= 1) return null;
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
  const a = octets[0];
  const b = octets[1];
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function parseIpv6Words(rawHost) {
  const host = String(rawHost || "")
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .split("%")[0];
  if (!host || host.indexOf(":") === -1) return null;

  const dcParts = host.split("::");
  if (dcParts.length > 2) return null;

  function parseSide(side) {
    if (!side) return [];
    const tokens = side.split(":");
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!tok) return null;
      if (tok.indexOf(".") !== -1) {
        if (i !== tokens.length - 1) return null;
        const v4 = parseIpv4Octets(tok);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
        out.push(parseInt(tok, 16));
      }
    }
    return out;
  }

  const left = parseSide(dcParts[0]);
  if (!left) return null;

  if (dcParts.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseSide(dcParts[1]);
  if (!right) return null;
  const zeroCount = 8 - left.length - right.length;
  if (zeroCount < 1) return null;

  const words = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < left.length; i++) words[i] = left[i];
  for (let i = 0; i < right.length; i++) words[left.length + zeroCount + i] = right[i];
  return words;
}

function isBlockedIpv6(host) {
  const words = parseIpv6Words(host);
  if (!words) return true;
  const w0 = words[0];
  const w1 = words[1];
  const w2 = words[2];

  // RFC 4291: 公网 Global Unicast IPv6 仅分配在 2000::/3；其余所有保留/回环/映射/私网/链路本地/组播段一律阻断
  if ((w0 & 0xe000) !== 0x2000) {
    return true;
  }
  if (w0 === 0x2001 && w1 === 0x0db8) return true;
  if (w0 === 0x2001 && w1 === 0x0000) return true;
  if (w0 === 0x2002) {
    return isBlockedIpv4([
      (w1 >>> 8) & 0xff,
      w1 & 0xff,
      (w2 >>> 8) & 0xff,
      w2 & 0xff,
    ]);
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
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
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

  if (host.indexOf(".") === -1) {
    return { ok: false, reason: "禁止抓取无公网后缀的内网主机名" };
  }

  return { ok: true, parsed };
}

function resolveRelativeUrl(baseParsed, ref) {
  const raw = String(ref || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return "";
  if (raw.startsWith("//")) return baseParsed.protocol + raw;
  if (raw.startsWith("/")) return baseParsed.origin + raw;
  const dir = baseParsed.pathname.replace(/\/[^/]*$/, "/");
  return baseParsed.origin + dir + raw;
}

// ============================================================================
// HTML 标题与最佳 Favicon 提取（单遍实体解码 + </head> 提前截断）
// ============================================================================

const NAMED_HTML_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  middot: "·",
  copy: "©",
};

function decodeHtmlEntities(str) {
  if (!str) return "";
  return String(str)
    .replace(
      /&(?:#x([0-9a-fA-F]+)|#(\d+)|([a-zA-Z]+));/g,
      (raw, hex, dec, name) => {
        if (hex) {
          const cp = parseInt(hex, 16);
          if (Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff) {
            return String.fromCodePoint(cp);
          }
          return raw;
        }
        if (dec) {
          const cp = parseInt(dec, 10);
          if (Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff) {
            return String.fromCodePoint(cp);
          }
          return raw;
        }
        if (name) {
          const mapped = NAMED_HTML_ENTITIES[name.toLowerCase()];
          if (mapped !== undefined) return mapped;
        }
        return raw;
      }
    )
    .replace(/\s+/g, " ")
    .trim();
}

function parseTagAttributes(tagStr) {
  const attrs = {};
  const attrRe = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m;
  while ((m = attrRe.exec(tagStr)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] || "";
    attrs[key] = val;
  }
  return attrs;
}

function extractMaxIconDimension(sizes, href) {
  let maxDim = 0;
  const src = String(sizes || "") + " " + String(href || "");
  const re = /(\d{2,4})\s*x\s*(\d{2,4})/gi;
  let m;
  while ((m = re.exec(src)) !== null) {
    const w = parseInt(m[1], 10);
    const h = parseInt(m[2], 10);
    if (Number.isFinite(w) && Number.isFinite(h) && w === h && w <= 2048) {
      if (w > maxDim) maxDim = w;
    }
  }
  if (maxDim === 0) {
    const nameDim = String(href || "").match(
      /(?:icon|logo|apple-touch-icon)[-_](\d{2,4})\.(?:png|webp|avif)/i
    );
    if (nameDim && nameDim[1]) {
      const d = parseInt(nameDim[1], 10);
      if (d >= 16 && d <= 1024) maxDim = d;
    }
  }
  return maxDim;
}

function scoreIconCandidate(rel, type, sizes, href, purpose) {
  const lowerRel = (rel || "").toLowerCase();
  const lowerType = (type || "").toLowerCase();
  const lowerHref = (href || "").toLowerCase();
  const lowerPurpose = (purpose || "").toLowerCase();
  const isMaskIcon = lowerRel.indexOf("mask-icon") !== -1;
  const isMonochrome =
    lowerPurpose.indexOf("monochrome") !== -1 &&
    lowerPurpose.indexOf("any") === -1;
  const isSvg =
    lowerType.indexOf("svg") !== -1 || /\.svg([?#]|$)/i.test(lowerHref);
  let score = 10;

  if (isSvg) {
    score += isMaskIcon || isMonochrome ? 25 : 105;
  }
  if (
    lowerRel.indexOf("apple-touch-icon") !== -1 ||
    lowerRel.indexOf("fluid-icon") !== -1
  ) {
    score += 82;
  } else if (lowerRel.indexOf("icon") !== -1 && !isMaskIcon) {
    score += 50;
  } else if (isMaskIcon) {
    score += 22;
  }

  const maxDim = extractMaxIconDimension(sizes, lowerHref);
  if (maxDim >= 180 && maxDim <= 1024) score += 48;
  else if (maxDim >= 120 && maxDim < 180) score += 38;
  else if (maxDim >= 96) score += 28;
  else if (maxDim >= 64) score += 18;
  else if (maxDim >= 48) score += 8;
  else if (maxDim > 0 && maxDim <= 24) score -= 18;
  else if (maxDim > 24 && maxDim <= 36) score -= 6;

  if (
    lowerPurpose.indexOf("monochrome") !== -1 &&
    lowerPurpose.indexOf("any") === -1
  ) {
    score -= 40;
  }

  if (/\.webp([?#]|$)/i.test(lowerHref) || lowerType.indexOf("webp") !== -1) {
    score += 18;
  } else if (/\.png([?#]|$)/i.test(lowerHref) || lowerType.indexOf("png") !== -1) {
    score += 16;
  } else if (/\.ico([?#]|$)/i.test(lowerHref)) {
    score += 4;
  }

  return score;
}

function extractManifestIconCandidates(rawManifestJson, baseParsed) {
  if (!rawManifestJson || !baseParsed) return [];
  try {
    const parsed = JSON.parse(String(rawManifestJson));
    if (!parsed || !Array.isArray(parsed.icons)) return [];
    const out = [];
    const seen = Object.create(null);
    for (let i = 0; i < parsed.icons.length; i++) {
      const item = parsed.icons[i];
      if (!item || typeof item.src !== "string" || !item.src.trim()) continue;
      const resolved = resolveRelativeUrl(baseParsed, item.src.trim());
      if (!resolved || seen[resolved]) continue;
      seen[resolved] = true;
      out.push({
        url: resolved,
        score: scoreIconCandidate(
          "icon",
          item.type,
          item.sizes,
          item.src,
          item.purpose
        ),
      });
    }
    out.sort((a, b) => b.score - a.score);
    return out;
  } catch (_) {
    return [];
  }
}

function extractHtmlMeta(html, baseParsed) {
  const capped = String(html || "").slice(0, 120000);
  const headEnd = capped.search(/<\/head\s*>/i);
  const snippet = headEnd !== -1 ? capped.slice(0, headEnd + 7) : capped;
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
        if (title) break;
      }
    }
  }

  const candidates = [];
  let manifestUrl = "";
  const linkRe = /<link\b[^>]*>/gi;
  let lm;
  while ((lm = linkRe.exec(snippet)) !== null) {
    const attrs = parseTagAttributes(lm[0]);
    const rel = (attrs.rel || "").toLowerCase();
    if (!attrs.href) continue;
    if (!manifestUrl && /\bmanifest\b/.test(rel)) {
      const resolvedMf = resolveRelativeUrl(baseParsed, attrs.href);
      if (resolvedMf) manifestUrl = resolvedMf;
      continue;
    }
    if (rel.indexOf("icon") !== -1 || rel.indexOf("apple-touch-icon") !== -1) {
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
  const orderedUrls = [];
  const seen = Object.create(null);
  function pushUnique(u) {
    if (u && !seen[u]) {
      seen[u] = true;
      orderedUrls.push(u);
    }
  }
  for (let i = 0; i < candidates.length; i++) {
    pushUnique(candidates[i].url);
  }
  const defaultFavicon = baseParsed.origin + "/favicon.ico";
  const rootAppleTouch = baseParsed.origin + "/apple-touch-icon.png";
  const iconUrl = candidates.length > 0 ? candidates[0].url : defaultFavicon;
  if (candidates.length === 0 || candidates[0].score < 110) {
    pushUnique(rootAppleTouch);
  }
  pushUnique(defaultFavicon);

  return {
    title: title || baseParsed.hostname,
    iconUrl,
    iconCandidates: orderedUrls,
    manifestUrl,
  };
}

// ============================================================================
// WebAuthn AuthenticatorData / 有界防 DoS CBOR 解析与 AAGUID 识别
// ============================================================================

const MAX_CBOR_INPUT_BYTES = 16384;
const MAX_CBOR_DEPTH = 6;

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

function decodeCborValue(bytes, offset, depth) {
  const curDepth = depth || 0;
  if (!bytes || bytes.length > MAX_CBOR_INPUT_BYTES || curDepth > MAX_CBOR_DEPTH) {
    throw new Error("CBOR payload exceeds safety limits");
  }
  if (offset >= bytes.length) {
    throw new Error("Unexpected CBOR EOF");
  }

  const initial = bytes[offset++];
  const major = initial >> 5;
  const additional = initial & 0x1f;
  if (additional >= 27) {
    throw new Error("Unsupported CBOR 64-bit or indefinite length");
  }

  let length = additional;
  if (additional === 24) {
    if (offset + 1 > bytes.length) throw new Error("Truncated CBOR uint8");
    length = bytes[offset++] & 0xff;
  } else if (additional === 25) {
    if (offset + 2 > bytes.length) throw new Error("Truncated CBOR uint16");
    length = ((bytes[offset] & 0xff) << 8) | (bytes[offset + 1] & 0xff);
    offset += 2;
  } else if (additional === 26) {
    if (offset + 4 > bytes.length) throw new Error("Truncated CBOR uint32");
    length =
      (((bytes[offset] & 0xff) << 24) |
        ((bytes[offset + 1] & 0xff) << 16) |
        ((bytes[offset + 2] & 0xff) << 8) |
        (bytes[offset + 3] & 0xff)) >>>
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
    if (length > bytes.length - offset) throw new Error("CBOR byte string out of bounds");
    return { value: bytes.slice(offset, offset + length), next: offset + length };
  }
  if (major === 3) {
    if (length > bytes.length - offset) throw new Error("CBOR text string out of bounds");
    return { value: bytesToUtf8(bytes.slice(offset, offset + length)), next: offset + length };
  }
  if (major === 4) {
    // 每个 CBOR 元素至少占 1 字节，严防伪造 0xffffffff 长度引发 42.9 亿次死循环 DoS
    if (length > bytes.length - offset) throw new Error("CBOR array length exceeds remaining bytes");
    const arr = [];
    for (let i = 0; i < length; i++) {
      const item = decodeCborValue(bytes, offset, curDepth + 1);
      arr.push(item.value);
      offset = item.next;
    }
    return { value: arr, next: offset };
  }
  if (major === 5) {
    if (length * 2 > bytes.length - offset) throw new Error("CBOR map length exceeds remaining bytes");
    const map = {};
    for (let i = 0; i < length; i++) {
      const k = decodeCborValue(bytes, offset, curDepth + 1);
      offset = k.next;
      const v = decodeCborValue(bytes, offset, curDepth + 1);
      offset = v.next;
      map[String(k.value)] = v.value;
    }
    return { value: map, next: offset };
  }
  if (major === 7) {
    if (additional === 20) return { value: false, next: offset };
    if (additional === 21) return { value: true, next: offset };
    if (additional === 22 || additional === 23) return { value: null, next: offset };
  }
  return { value: null, next: offset };
}

function parseAuthenticatorData(authDataBytes) {
  if (!authDataBytes || authDataBytes.length < 37) {
    return null;
  }
  const rpIdHash = authDataBytes.slice(0, 32);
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
    const credIdLen = ((authDataBytes[53] & 0xff) << 8) | (authDataBytes[54] & 0xff);
    const credStart = 55;
    const credEnd = credStart + credIdLen;
    if (credEnd <= authDataBytes.length) {
      credentialId = base64UrlEncodeBytes(authDataBytes.slice(credStart, credEnd));
      if (credEnd < authDataBytes.length) {
        // 精确按首个 CBOR 值边界切取 COSE_Key，剥离可能紧跟其后的 ED (0x80) WebAuthn extensions 数据
        try {
          const coseDecoded = decodeCborValue(authDataBytes, credEnd, 0);
          if (
            coseDecoded &&
            coseDecoded.next > credEnd &&
            coseDecoded.next <= authDataBytes.length
          ) {
            cosePublicKeyB64Url = base64UrlEncodeBytes(
              authDataBytes.slice(credEnd, coseDecoded.next)
            );
          } else {
            cosePublicKeyB64Url = base64UrlEncodeBytes(authDataBytes.slice(credEnd));
          }
        } catch (_) {
          cosePublicKeyB64Url = base64UrlEncodeBytes(authDataBytes.slice(credEnd));
        }
      }
    }
  }

  return {
    rpIdHash,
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
  if (!raw.length || raw.length > MAX_CBOR_INPUT_BYTES) return null;
  try {
    const decoded = decodeCborValue(raw, 0, 0);
    if (!decoded || !decoded.value || typeof decoded.value !== "object") {
      return null;
    }
    const authData = decoded.value.authData;
    if (!Array.isArray(authData)) return null;
    return parseAuthenticatorData(authData);
  } catch (_) {
    return null;
  }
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

// ============================================================================
// WebAuthn COSE / SPKI 公钥解析与纯 JS BigInt 密码学验签（ES256 P-256 & RS256）
// Goja 原生支持 ES2020 BigInt，零外部子进程开销，100% 兼容 Alpine 容器与 Node VM
// ============================================================================

const P256_P = BigInt(
  "0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff"
);
const P256_A = BigInt(
  "0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc"
);
const P256_B = BigInt(
  "0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b"
);
const P256_N = BigInt(
  "0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551"
);
const P256_G = {
  x: BigInt(
    "0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296"
  ),
  y: BigInt(
    "0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5"
  ),
};

// RFC 8017 §9.2 Notes 1: DER DigestInfo prefix for SHA-256 (19 bytes)
const RSA_SHA256_DIGEST_INFO_PREFIX = [
  0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04,
  0x02, 0x01, 0x05, 0x00, 0x04, 0x20,
];

// OID 1.2.840.10045.2.1 (id-ecPublicKey) & 1.2.840.10045.3.1.7 (prime256v1 / P-256)
const OID_EC_PUBLIC_KEY = [0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01];
const OID_PRIME256V1 = [0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07];
// OID 1.2.840.113549.1.1.1 (rsaEncryption)
const OID_RSA_ENCRYPTION = [
  0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01,
];

const BI_ZERO = BigInt(0);
const BI_ONE = BigInt(1);
const BI_TWO = BigInt(2);
const BI_THREE = BigInt(3);
const BI_EIGHT = BigInt(8);
const BI_BYTE_MASK = BigInt(0xff);

function bytesToBigInt(bytes) {
  let acc = BI_ZERO;
  for (let i = 0; i < bytes.length; i++) {
    acc = (acc << BI_EIGHT) | BigInt(bytes[i] & 0xff);
  }
  return acc;
}

function bigIntToFixedBytes(val, byteLen) {
  const out = new Array(byteLen);
  let cur = val;
  for (let i = byteLen - 1; i >= 0; i--) {
    out[i] = Number(cur & BI_BYTE_MASK);
    cur >>= BI_EIGHT;
  }
  return out;
}

function stripLeadingZeroBytes(bytes) {
  if (!Array.isArray(bytes) || bytes.length === 0) return [];
  let start = 0;
  while (start < bytes.length - 1 && (bytes[start] & 0xff) === 0) {
    start++;
  }
  return bytes.slice(start);
}

function modPos(a, m) {
  const r = a % m;
  return r >= BI_ZERO ? r : r + m;
}

function modInverse(a, m) {
  let t = BI_ZERO;
  let newT = BI_ONE;
  let r = m;
  let newR = modPos(a, m);
  if (newR === BI_ZERO) return BI_ZERO;
  while (newR !== BI_ZERO) {
    const q = r / newR;
    const tmpT = t - q * newT;
    t = newT;
    newT = tmpT;
    const tmpR = r - q * newR;
    r = newR;
    newR = tmpR;
  }
  if (r !== BI_ONE) return BI_ZERO;
  return t < BI_ZERO ? t + m : t;
}

function modPow(base, exp, mod) {
  if (mod <= BI_ONE) return BI_ZERO;
  let result = BI_ONE;
  let b = modPos(base, mod);
  let e = exp;
  while (e > BI_ZERO) {
    if ((e & BI_ONE) === BI_ONE) {
      result = (result * b) % mod;
    }
    e >>= BI_ONE;
    if (e > BI_ZERO) {
      b = (b * b) % mod;
    }
  }
  return result;
}

function isPointOnP256(x, y) {
  if (x <= BI_ZERO || x >= P256_P || y <= BI_ZERO || y >= P256_P) {
    return false;
  }
  const lhs = (y * y) % P256_P;
  const x2 = (x * x) % P256_P;
  const x3 = (x2 * x) % P256_P;
  const rhs = modPos(x3 + P256_A * x + P256_B, P256_P);
  return lhs === rhs;
}

function p256PointAdd(P, Q) {
  if (!P) return Q;
  if (!Q) return P;

  let lambda;
  if (P.x === Q.x) {
    if ((P.y + Q.y) % P256_P === BI_ZERO) {
      return null;
    }
    const num = modPos(BI_THREE * ((P.x * P.x) % P256_P) + P256_A, P256_P);
    const denInv = modInverse((BI_TWO * P.y) % P256_P, P256_P);
    if (denInv === BI_ZERO) return null;
    lambda = (num * denInv) % P256_P;
  } else {
    const num = modPos(Q.y - P.y, P256_P);
    const denInv = modInverse(modPos(Q.x - P.x, P256_P), P256_P);
    if (denInv === BI_ZERO) return null;
    lambda = (num * denInv) % P256_P;
  }

  const x3 = modPos(lambda * lambda - P.x - Q.x, P256_P);
  const y3 = modPos(lambda * (P.x - x3) - P.y, P256_P);
  return { x: x3, y: y3 };
}

/**
 * Shamir's Trick 双标量乘计算 R = u1 * G + u2 * Q
 */
function p256ShamirLinearComb(u1, u2, Q) {
  const GplusQ = p256PointAdd(P256_G, Q);
  let R = null;
  for (let i = 255; i >= 0; i--) {
    if (R) {
      R = p256PointAdd(R, R);
    }
    const shift = BigInt(i);
    const b1 = ((u1 >> shift) & BI_ONE) === BI_ONE;
    const b2 = ((u2 >> shift) & BI_ONE) === BI_ONE;
    if (b1 && b2) {
      R = p256PointAdd(R, GplusQ);
    } else if (b1) {
      R = p256PointAdd(R, P256_G);
    } else if (b2) {
      R = p256PointAdd(R, Q);
    }
  }
  return R;
}

function readDerElement(bytes, offset) {
  if (!bytes || offset < 0 || offset + 2 > bytes.length) return null;
  const tag = bytes[offset] & 0xff;
  const firstLen = bytes[offset + 1] & 0xff;
  let pos = offset + 2;
  let len = 0;
  if (firstLen < 0x80) {
    len = firstLen;
  } else if (firstLen === 0x81) {
    if (pos + 1 > bytes.length) return null;
    len = bytes[pos++] & 0xff;
    if (len < 0x80) return null;
  } else if (firstLen === 0x82) {
    if (pos + 2 > bytes.length) return null;
    len = ((bytes[pos] & 0xff) << 8) | (bytes[pos + 1] & 0xff);
    pos += 2;
    if (len < 0x100) return null;
  } else {
    return null;
  }
  if (pos + len > bytes.length) return null;
  return { tag, start: pos, len, end: pos + len };
}

function readDerPositiveIntBytes(bytes, offset, maxByteLen) {
  const el = readDerElement(bytes, offset);
  if (!el || el.tag !== 0x02 || el.len < 1) return null;
  if ((bytes[el.start] & 0x80) !== 0) return null;
  if (
    el.len > 1 &&
    (bytes[el.start] & 0xff) === 0x00 &&
    (bytes[el.start + 1] & 0x80) === 0
  ) {
    return null;
  }
  let rawStart = el.start;
  while (rawStart < el.end - 1 && (bytes[rawStart] & 0xff) === 0x00) {
    rawStart++;
  }
  const cleanBytes = bytes.slice(rawStart, el.end);
  if (maxByteLen && cleanBytes.length > maxByteLen) return null;
  return { bytes: cleanBytes, end: el.end };
}

function bytesSliceEquals(bytes, start, expected) {
  if (!bytes || start + expected.length > bytes.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if ((bytes[start + i] & 0xff) !== (expected[i] & 0xff)) return false;
  }
  return true;
}

function buildValidatedP256Key(xBytes, yBytes) {
  if (
    !Array.isArray(xBytes) ||
    xBytes.length !== 32 ||
    !Array.isArray(yBytes) ||
    yBytes.length !== 32
  ) {
    return null;
  }
  const x = bytesToBigInt(xBytes);
  const y = bytesToBigInt(yBytes);
  if (!isPointOnP256(x, y)) return null;
  return {
    kty: "EC2",
    alg: -7,
    crv: 1,
    x,
    y,
  };
}

function buildValidatedRsaKey(nBytesRaw, eBytesRaw) {
  const nBytes = stripLeadingZeroBytes(nBytesRaw);
  const eBytes = stripLeadingZeroBytes(eBytesRaw);
  if (
    nBytes.length < 256 ||
    nBytes.length > 512 ||
    eBytes.length < 1 ||
    eBytes.length > 32
  ) {
    return null;
  }
  const n = bytesToBigInt(nBytes);
  const e = bytesToBigInt(eBytes);
  if ((n & BI_ONE) !== BI_ONE || e < BI_THREE || (e & BI_ONE) !== BI_ONE || e >= n) {
    return null;
  }
  return {
    kty: "RSA",
    alg: -257,
    n,
    e,
    modBytesLen: nBytes.length,
  };
}

/**
 * 解析标准 COSE_Key CBOR Map（支持 ES256 / ECDSA P-256 alg:-7 与 RS256 / RSASSA-PKCS1-v1_5 alg:-257）
 */
function parseCosePublicKeyMap(coseMap) {
  if (!coseMap || typeof coseMap !== "object" || Array.isArray(coseMap)) {
    return null;
  }
  const kty = coseMap["1"];
  const alg = coseMap["3"];

  if (kty === 2) {
    if (alg !== undefined && alg !== -7) return null;
    if (coseMap["-1"] !== 1) return null;
    return buildValidatedP256Key(coseMap["-2"], coseMap["-3"]);
  }

  if (kty === 3) {
    if (alg !== undefined && alg !== -257) return null;
    if (!Array.isArray(coseMap["-1"]) || !Array.isArray(coseMap["-2"])) {
      return null;
    }
    return buildValidatedRsaKey(coseMap["-1"], coseMap["-2"]);
  }

  return null;
}

function parseCosePublicKey(coseBytes) {
  if (!Array.isArray(coseBytes) || coseBytes.length < 16 || coseBytes.length > MAX_CBOR_INPUT_BYTES) {
    return null;
  }
  if ((coseBytes[0] >> 5) !== 5) return null;
  try {
    const decoded = decodeCborValue(coseBytes, 0, 0);
    if (!decoded || !decoded.value) return null;
    return parseCosePublicKeyMap(decoded.value);
  } catch (_) {
    return null;
  }
}

/**
 * 兼容解析 ASN.1 DER SubjectPublicKeyInfo (SPKI) 公钥（无缝兼容历史存量浏览器 getPublicKey() 记录）
 */
function parseSpkiPublicKey(spkiBytes) {
  if (!Array.isArray(spkiBytes) || spkiBytes.length < 64 || spkiBytes.length > 4096) {
    return null;
  }
  const outer = readDerElement(spkiBytes, 0);
  if (!outer || outer.tag !== 0x30 || outer.end !== spkiBytes.length) return null;

  const algSeq = readDerElement(spkiBytes, outer.start);
  if (!algSeq || algSeq.tag !== 0x30) return null;

  const bitStr = readDerElement(spkiBytes, algSeq.end);
  if (
    !bitStr ||
    bitStr.tag !== 0x03 ||
    bitStr.end !== outer.end ||
    bitStr.len < 2 ||
    (spkiBytes[bitStr.start] & 0xff) !== 0x00
  ) {
    return null;
  }

  const algOid = readDerElement(spkiBytes, algSeq.start);
  if (!algOid || algOid.tag !== 0x06) return null;

  const keyPayload = spkiBytes.slice(bitStr.start + 1, bitStr.end);

  // EC P-256 SPKI
  if (
    algOid.len === OID_EC_PUBLIC_KEY.length &&
    bytesSliceEquals(spkiBytes, algOid.start, OID_EC_PUBLIC_KEY)
  ) {
    const curveOid = readDerElement(spkiBytes, algOid.end);
    if (
      !curveOid ||
      curveOid.tag !== 0x06 ||
      curveOid.end !== algSeq.end ||
      curveOid.len !== OID_PRIME256V1.length ||
      !bytesSliceEquals(spkiBytes, curveOid.start, OID_PRIME256V1)
    ) {
      return null;
    }
    if (keyPayload.length !== 65 || (keyPayload[0] & 0xff) !== 0x04) return null;
    return buildValidatedP256Key(keyPayload.slice(1, 33), keyPayload.slice(33, 65));
  }

  // RSA SPKI
  if (
    algOid.len === OID_RSA_ENCRYPTION.length &&
    bytesSliceEquals(spkiBytes, algOid.start, OID_RSA_ENCRYPTION)
  ) {
    const rsaSeq = readDerElement(keyPayload, 0);
    if (!rsaSeq || rsaSeq.tag !== 0x30 || rsaSeq.end !== keyPayload.length) {
      return null;
    }
    const modInt = readDerPositiveIntBytes(keyPayload, rsaSeq.start, 512);
    if (!modInt) return null;
    const expInt = readDerPositiveIntBytes(keyPayload, modInt.end, 32);
    if (!expInt || expInt.end !== rsaSeq.end) return null;
    return buildValidatedRsaKey(modInt.bytes, expInt.bytes);
  }

  return null;
}

function parseWebAuthnPublicKey(publicKeyB64Url) {
  const bytes = base64UrlDecodeToBytes(String(publicKeyB64Url || "").trim());
  if (!bytes.length) return null;
  const firstMajor = (bytes[0] & 0xff) >> 5;
  if (firstMajor === 5) {
    return parseCosePublicKey(bytes);
  }
  if ((bytes[0] & 0xff) === 0x30) {
    return parseSpkiPublicKey(bytes);
  }
  return null;
}

function parseDerEcdsaSignature(sigBytes) {
  if (!Array.isArray(sigBytes) || sigBytes.length < 8 || sigBytes.length > 74) {
    return null;
  }
  const seq = readDerElement(sigBytes, 0);
  if (!seq || seq.tag !== 0x30 || seq.end !== sigBytes.length) return null;

  const rPart = readDerPositiveIntBytes(sigBytes, seq.start, 32);
  if (!rPart) return null;
  const sPart = readDerPositiveIntBytes(sigBytes, rPart.end, 32);
  if (!sPart || sPart.end !== seq.end) return null;

  const r = bytesToBigInt(rPart.bytes);
  const s = bytesToBigInt(sPart.bytes);
  if (r <= BI_ZERO || r >= P256_N || s <= BI_ZERO || s >= P256_N) {
    return null;
  }
  return { r, s };
}

function verifyEcdsaP256Sha256(pubKey, msgHashBytes, sigBytes) {
  if (!pubKey || pubKey.kty !== "EC2" || !msgHashBytes || msgHashBytes.length !== 32) {
    return false;
  }
  const parsedSig = parseDerEcdsaSignature(sigBytes);
  if (!parsedSig) return false;

  const e = bytesToBigInt(msgHashBytes);
  const w = modInverse(parsedSig.s, P256_N);
  if (w === BI_ZERO) return false;

  const u1 = (e * w) % P256_N;
  const u2 = (parsedSig.r * w) % P256_N;
  const R = p256ShamirLinearComb(u1, u2, { x: pubKey.x, y: pubKey.y });
  if (!R) return false;

  return (R.x % P256_N) === parsedSig.r;
}

function verifyRsaPkcs1Sha256(pubKey, msgHashBytes, sigBytes) {
  if (!pubKey || pubKey.kty !== "RSA" || !msgHashBytes || msgHashBytes.length !== 32) {
    return false;
  }
  const k = pubKey.modBytesLen;
  if (!Array.isArray(sigBytes) || sigBytes.length !== k) return false;

  const s = bytesToBigInt(sigBytes);
  if (s < BI_ZERO || s >= pubKey.n) return false;

  const m = modPow(s, pubKey.e, pubKey.n);
  const em = bigIntToFixedBytes(m, k);

  const tLen = RSA_SHA256_DIGEST_INFO_PREFIX.length + 32; // 51
  const psLen = k - 3 - tLen;
  if (psLen < 8) return false;

  const expectedEm = new Array(k);
  let pos = 0;
  expectedEm[pos++] = 0x00;
  expectedEm[pos++] = 0x01;
  for (let i = 0; i < psLen; i++) expectedEm[pos++] = 0xff;
  expectedEm[pos++] = 0x00;
  for (let i = 0; i < RSA_SHA256_DIGEST_INFO_PREFIX.length; i++) {
    expectedEm[pos++] = RSA_SHA256_DIGEST_INFO_PREFIX[i];
  }
  for (let i = 0; i < 32; i++) {
    expectedEm[pos++] = msgHashBytes[i] & 0xff;
  }

  return constantTimeEqualBytes(em, expectedEm);
}

/**
 * 验证 WebAuthn Assertion 真实公钥密码学签名：
 * SignedData = authenticatorData || SHA256(clientDataJSON)
 */
function verifyWebAuthnSignature(params) {
  if (!params) return false;
  const {
    publicKeyB64Url,
    authenticatorDataBytes,
    clientDataBytes,
    signatureBytes,
  } = params;
  if (
    !Array.isArray(authenticatorDataBytes) ||
    authenticatorDataBytes.length < 37 ||
    !Array.isArray(clientDataBytes) ||
    clientDataBytes.length === 0 ||
    !Array.isArray(signatureBytes) ||
    signatureBytes.length === 0
  ) {
    return false;
  }

  const parsedKey = parseWebAuthnPublicKey(publicKeyB64Url);
  if (!parsedKey) return false;

  const clientDataHash = sha256Bytes(clientDataBytes);
  const signedData = authenticatorDataBytes.concat(clientDataHash);
  const msgHashBytes = sha256Bytes(signedData);

  if (parsedKey.kty === "EC2") {
    return verifyEcdsaP256Sha256(parsedKey, msgHashBytes, signatureBytes);
  }
  if (parsedKey.kty === "RSA") {
    return verifyRsaPkcs1Sha256(parsedKey, msgHashBytes, signatureBytes);
  }
  return false;
}

const PROCESS_INSTANCE_STORE_KEY = "ktab_process_instance_id";

/**
 * 返回当前运行中 PocketBase 进程内存的唯一代际 ID（仅存于 $app.store()，不读取环境变量 KTAB_BOOT_ID）。
 * 无论是 supervisor 拉起新子进程还是 app.restoreBackup() 通过 execve 原地替换进程，该值都会改变。
 */
function resolveProcessInstanceId(app) {
  if (!app || typeof app.store !== "function") return "";
  const store = app.store();
  if (!store) return "";
  const cached = store.get(PROCESS_INSTANCE_STORE_KEY);
  if (cached) return String(cached);
  const generated =
    "inst-" + Date.now() + "-" + Math.floor(Math.random() * 1000000000);
  store.set(PROCESS_INSTANCE_STORE_KEY, generated);
  return generated;
}

module.exports = {
  AAGUID_PROVIDERS,
  jsonError,
  readBody,
  requireAdmin,
  findFirstOrNull,
  resolveProcessInstanceId,
  trackBoundedStoreEntry,
  utf8ToBytes,
  bytesToUtf8,
  bytesToBase64,
  base64EncodeUtf8,
  base64UrlEncodeBytes,
  base64UrlEncodeUtf8,
  base64UrlDecodeToBytes,
  base64UrlDecodeToUtf8,
  bytesToBase32,
  base32ToBytes,
  sha1Bytes,
  sha256Bytes,
  bytesToHex,
  sha256Hex,
  generatePbId,
  isValidPbId,
  hmacSha1Bytes,
  generateTotpCode,
  verifyTotpCode,
  generateTotpSecretFromRandomString,
  constantTimeEqual,
  constantTimeEqualBytes,
  parseHttpUrl,
  validateSafeUrl,
  resolveRelativeUrl,
  decodeHtmlEntities,
  extractHtmlMeta,
  extractManifestIconCandidates,
  decodeCborValue,
  parseAuthenticatorData,
  parseAttestationObject,
  resolveProviderName,
  parseCosePublicKey,
  parseWebAuthnPublicKey,
  parseDerEcdsaSignature,
  verifyWebAuthnSignature,
};
