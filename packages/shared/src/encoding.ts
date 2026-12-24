/**
 * 纯 ES2022 Base64 / Base64URL / DataURL 字节编解码工具（零 DOM atob/btoa/Blob 依赖，零 Node Buffer 依赖）
 */

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}
B64_LOOKUP['-'.charCodeAt(0)] = 62;
B64_LOOKUP['_'.charCodeAt(0)] = 63;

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
    mime: mimeMatch[1]!.toLowerCase(),
    bytes,
  };
}
