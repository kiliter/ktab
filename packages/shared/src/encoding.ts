/**
 * 纯 ES2022 Base64 / Base64URL / DataURL 字节编解码与图标文件命名工具
 * （零 DOM atob/btoa 依赖，零 Node Buffer 依赖）
 */

declare global {
  interface Blob {
    readonly size: number;
    readonly type: string;
    arrayBuffer(): Promise<ArrayBuffer>;
    text(): Promise<string>;
  }
}

/** 无损矢量 SVG 图标最大字节上限：256KB（与服务端 & CF Worker MAX_ICON_BYTES 对齐） */
export const MAX_SVG_ICON_BYTES = 256 * 1024;

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}
B64_LOOKUP['-'.charCodeAt(0)] = 62;
B64_LOOKUP['_'.charCodeAt(0)] = 63;

export function encodeUtf8Bytes(input: string): Uint8Array {
  if (!input) return new Uint8Array(0);
  const out: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let cp = input.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < input.length) {
      const low = input.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        cp = ((cp - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
        i += 1;
      } else {
        cp = 0xfffd;
      }
    } else if (cp >= 0xdc00 && cp <= 0xdfff) {
      cp = 0xfffd;
    }

    if (cp <= 0x7f) {
      out.push(cp);
    } else if (cp <= 0x7ff) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp <= 0xffff) {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    }
  }
  return new Uint8Array(out);
}

export function bytesToBase64(input: Uint8Array | ArrayBuffer): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const len = bytes.byteLength;
  if (len === 0) return '';

  const chunks: string[] = [];
  const CHUNK_TRIPLETS = 2048; // 6144 bytes -> 8192 chars per chunk
  let chunkChars: string[] = [];

  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i]!;
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1]! : 0;
    const b2 = has2 ? bytes[i + 2]! : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;

    chunkChars.push(
      B64_CHARS[(triplet >> 18) & 0x3f]!,
      B64_CHARS[(triplet >> 12) & 0x3f]!,
      has1 ? B64_CHARS[(triplet >> 6) & 0x3f]! : '=',
      has2 ? B64_CHARS[triplet & 0x3f]! : '='
    );

    if (chunkChars.length >= CHUNK_TRIPLETS * 4) {
      chunks.push(chunkChars.join(''));
      chunkChars = [];
    }
  }

  if (chunkChars.length > 0) {
    chunks.push(chunkChars.join(''));
  }
  return chunks.length === 1 ? chunks[0]! : chunks.join('');
}

export function bytesToBase64Url(input: Uint8Array | ArrayBuffer): string {
  return bytesToBase64(input)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function base64ToBytes(input: string): Uint8Array {
  if (!input) return new Uint8Array(0);
  const len = input.length;
  // Upper-bound byte capacity
  const temp = new Uint8Array(Math.ceil((len * 3) / 4));
  let writeIdx = 0;
  let buffer = 0;
  let bits = 0;

  for (let i = 0; i < len; i++) {
    const code = input.charCodeAt(i);
    if (code === 61 /* '=' */) break;
    if (code >= 128) continue;
    const val = B64_LOOKUP[code]!;
    if (val < 0) continue;

    buffer = (buffer << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      temp[writeIdx++] = (buffer >> bits) & 0xff;
    }
  }

  return writeIdx === temp.length ? temp : temp.subarray(0, writeIdx).slice();
}

export function base64UrlToBytes(input: string): Uint8Array {
  return base64ToBytes(input);
}

export function parseBase64DataUrl(
  dataUrl: string
): { mime: string; bytes: Uint8Array } | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx <= 0) return null;
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  if (!body) return null;
  const mimeMatch = /^data:([^;,]+)(?:;[^,]*)?;base64$/i.exec(header.trim());
  if (!mimeMatch) return null;
  const bytes = base64ToBytes(body);
  return {
    mime: mimeMatch[1]!.trim().toLowerCase(),
    bytes,
  };
}

function isValidSvgTextSnippet(svgText: string): boolean {
  const head = svgText.slice(0, 1024).trimStart().toLowerCase();
  if (
    !head ||
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<head') ||
    head.startsWith('<body')
  ) {
    return false;
  }
  return /<svg[\s>/]/i.test(svgText);
}

/**
 * 解析图像 DataURL（同时兼容 `;base64` 位图/SVG 与非 `;base64` 的 UTF-8/URL 编码 `data:image/svg+xml,...`）。
 * SVG 强制校验 `<= 256KB`（`MAX_SVG_ICON_BYTES`）与合法 `<svg` 根节点。
 */
export function dataUrlToBlob(
  dataUrl: string,
  options?: { maxBytes?: number }
): Blob | null {
  if (typeof dataUrl !== 'string' || !dataUrl) return null;
  const BlobCtor = (
    globalThis as unknown as {
      Blob?: new (parts: Uint8Array[], opts?: { type?: string }) => Blob;
    }
  ).Blob;
  if (!BlobCtor) return null;

  const trimmed = dataUrl.trim();
  const commaIdx = trimmed.indexOf(',');
  if (commaIdx <= 0) return null;

  const header = trimmed.slice(0, commaIdx).trim();
  const body = trimmed.slice(commaIdx + 1);
  if (!body) return null;

  const headerMatch = /^data:([^;,]+)((?:;[^,]*)?)$/i.exec(header);
  if (!headerMatch) return null;

  const mime = headerMatch[1]!.trim().toLowerCase();
  const params = (headerMatch[2] || '').toLowerCase();
  const isBase64 = /(?:^|;)\s*base64\s*(?:;|$)/i.test(params);
  const isSvg = mime === 'image/svg+xml';
  const effectiveMaxBytes = isSvg
    ? Math.min(options?.maxBytes ?? MAX_SVG_ICON_BYTES, MAX_SVG_ICON_BYTES)
    : options?.maxBytes;

  try {
    if (isBase64) {
      if (
        effectiveMaxBytes !== undefined &&
        body.length > Math.ceil((effectiveMaxBytes + 3) * (4 / 3)) + 256
      ) {
        // 允许含空白换行的 Base64 继续走精确字节长度复核，极端超长直接拒绝
        const compactLen = body.replace(/\s+/g, '').length;
        if (Math.floor((compactLen * 3) / 4) > effectiveMaxBytes + 3) {
          return null;
        }
      }
      const bytes = base64ToBytes(body);
      if (bytes.byteLength === 0) return null;
      if (effectiveMaxBytes !== undefined && bytes.byteLength > effectiveMaxBytes) {
        return null;
      }
      if (isSvg) {
        // 核验 Base64 解码后的 SVG 头部非 HTML 错误页且包含 <svg
        let asciiHead = '';
        const scanLen = Math.min(bytes.byteLength, 2048);
        for (let i = 0; i < scanLen; i++) {
          asciiHead += String.fromCharCode(bytes[i]!);
        }
        if (!isValidSvgTextSnippet(asciiHead)) {
          return null;
        }
      }
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return new BlobCtor([copy], { type: mime || 'image/webp' });
    }

    // 非 ;base64 仅支持无损矢量 data:image/svg+xml,...（含百分号编码或原始 UTF-8 SVG）
    if (!isSvg) {
      return null;
    }
    const maxRawChars = (effectiveMaxBytes ?? MAX_SVG_ICON_BYTES) * 3 + 128;
    if (body.length > maxRawChars) {
      return null;
    }

    const decodedSvg = body.includes('%') ? decodeURIComponent(body) : body;
    if (!isValidSvgTextSnippet(decodedSvg)) {
      return null;
    }

    const bytes = encodeUtf8Bytes(decodedSvg);
    const limit = effectiveMaxBytes ?? MAX_SVG_ICON_BYTES;
    if (bytes.byteLength === 0 || bytes.byteLength > limit) {
      return null;
    }

    return new BlobCtor([bytes], { type: 'image/svg+xml' });
  } catch {
    return null;
  }
}

/**
 * 将图像 MIME 类型精确映射为 PocketBase 上传文件名（避免 `X-Content-Type-Options: nosniff` 下扩展名与真实字节失配裂图）
 */
export function mimeToIconFilename(mimeType: string): string {
  const clean = (mimeType || '').split(';')[0]!.trim().toLowerCase();
  switch (clean) {
    case 'image/svg+xml':
      return 'icon.svg';
    case 'image/webp':
      return 'icon.webp';
    case 'image/png':
      return 'icon.png';
    case 'image/x-icon':
    case 'image/vnd.microsoft.icon':
    case 'image/ico':
      return 'icon.ico';
    case 'image/jpeg':
    case 'image/jpg':
      return 'icon.jpg';
    case 'image/gif':
      return 'icon.gif';
    case 'image/avif':
      return 'icon.avif';
    default:
      return 'icon.webp';
  }
}
