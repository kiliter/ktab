/**
 * Zero-dependency ISO/IEC 18004 Byte-Mode QR Code Matrix & SVG Path Generator (Versions 1..10, EC Level L).
 * Supports payloads up to 271 UTF-8 bytes (comfortably covering all `otpauth://totp/...` URIs).
 */

interface VersionSpec {
  totalCodewords: number;
  ecPerBlock: number;
  numBlocks1: number;
  dataPerBlock1: number;
  numBlocks2: number;
  dataPerBlock2: number;
  alignCoords: readonly number[];
}

// ISO/IEC 18004 Table 9 & Annex E (Error Correction Level L = ~7%)
const VERSION_SPECS_L: Readonly<Record<number, VersionSpec>> = {
  1: { totalCodewords: 26, ecPerBlock: 7, numBlocks1: 1, dataPerBlock1: 19, numBlocks2: 0, dataPerBlock2: 0, alignCoords: [] },
  2: { totalCodewords: 44, ecPerBlock: 10, numBlocks1: 1, dataPerBlock1: 34, numBlocks2: 0, dataPerBlock2: 0, alignCoords: [6, 18] },
  3: { totalCodewords: 70, ecPerBlock: 15, numBlocks1: 1, dataPerBlock1: 55, numBlocks2: 0, dataPerBlock2: 0, alignCoords: [6, 22] },
  4: { totalCodewords: 100, ecPerBlock: 20, numBlocks1: 1, dataPerBlock1: 80, numBlocks2: 0, dataPerBlock2: 0, alignCoords: [6, 26] },
  5: { totalCodewords: 134, ecPerBlock: 26, numBlocks1: 1, dataPerBlock1: 108, numBlocks2: 0, dataPerBlock2: 0, alignCoords: [6, 30] },
  6: { totalCodewords: 172, ecPerBlock: 18, numBlocks1: 2, dataPerBlock1: 68, numBlocks2: 0, dataPerBlock2: 0, alignCoords: [6, 34] },
  7: { totalCodewords: 196, ecPerBlock: 20, numBlocks1: 2, dataPerBlock1: 78, numBlocks2: 0, dataPerBlock2: 0, alignCoords: [6, 22, 38] },
  8: { totalCodewords: 242, ecPerBlock: 24, numBlocks1: 2, dataPerBlock1: 97, numBlocks2: 0, dataPerBlock2: 0, alignCoords: [6, 24, 42] },
  9: { totalCodewords: 292, ecPerBlock: 30, numBlocks1: 2, dataPerBlock1: 116, numBlocks2: 0, dataPerBlock2: 0, alignCoords: [6, 26, 46] },
  10: { totalCodewords: 346, ecPerBlock: 18, numBlocks1: 2, dataPerBlock1: 68, numBlocks2: 2, dataPerBlock2: 69, alignCoords: [6, 28, 50] },
};

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255]!;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]!;
      next[j + 1] ^= gfMul(poly[j]!, factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data: Uint8Array, degree: number): Uint8Array {
  const gen = rsGeneratorPoly(degree);
  const rem = new Uint8Array(degree);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i]! ^ rem[0]!;
    rem.copyWithin(0, 1);
    rem[degree - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < degree; j++) {
        rem[j] ^= gfMul(gen[j + 1]!, factor);
      }
    }
  }
  return rem;
}

function computeFormatBitsL(mask: number): number {
  // EC Level L = 0b01
  const data = (0b01 << 3) | (mask & 0x07);
  let rem = data << 10;
  for (let bit = 14; bit >= 10; bit--) {
    if ((rem >>> bit) & 1) {
      rem ^= 0x537 << (bit - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let bit = 17; bit >= 12; bit--) {
    if ((rem >>> bit) & 1) {
      rem ^= 0x1f25 << (bit - 12);
    }
  }
  return (version << 12) | rem;
}

export function encodeQrMatrix(text: string): { size: number; modules: Uint8Array } | null {
  const payload = new TextEncoder().encode(text);
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    const spec = VERSION_SPECS_L[v]!;
    const dataCap =
      spec.numBlocks1 * spec.dataPerBlock1 + spec.numBlocks2 * spec.dataPerBlock2;
    const headerBits = v <= 9 ? 4 + 8 : 4 + 16;
    if (Math.ceil((headerBits + payload.length * 8) / 8) <= dataCap) {
      version = v;
      break;
    }
  }
  if (version === 0) return null;

  const spec = VERSION_SPECS_L[version]!;
  const totalDataBytes =
    spec.numBlocks1 * spec.dataPerBlock1 + spec.numBlocks2 * spec.dataPerBlock2;

  const bits: number[] = [];
  const pushBits = (val: number, count: number) => {
    for (let i = count - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Byte mode indicator (0100) + character count
  pushBits(0b0100, 4);
  pushBits(payload.length, version <= 9 ? 8 : 16);
  for (const byte of payload) {
    pushBits(byte, 8);
  }

  const maxDataBits = totalDataBytes * 8;
  pushBits(0, Math.min(4, maxDataBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(totalDataBytes);
  for (let i = 0; i < bits.length / 8; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) {
      b = (b << 1) | bits[i * 8 + j]!;
    }
    dataBytes[i] = b;
  }
  const padBytes = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < totalDataBytes; i++, p++) {
    dataBytes[i] = padBytes[p & 1]!;
  }

  // Split into RS blocks & interleave
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let b = 0; b < spec.numBlocks1; b++) {
    const slice = dataBytes.subarray(offset, offset + spec.dataPerBlock1);
    offset += spec.dataPerBlock1;
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeRemainder(slice, spec.ecPerBlock));
  }
  for (let b = 0; b < spec.numBlocks2; b++) {
    const slice = dataBytes.subarray(offset, offset + spec.dataPerBlock2);
    offset += spec.dataPerBlock2;
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeRemainder(slice, spec.ecPerBlock));
  }

  const finalCodewords: number[] = [];
  const maxBlockLen = Math.max(spec.dataPerBlock1, spec.dataPerBlock2);
  for (let i = 0; i < maxBlockLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) finalCodewords.push(blk[i]!);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const blk of ecBlocks) {
      finalCodewords.push(blk[i]!);
    }
  }

  const size = version * 4 + 17;
  const modules = new Uint8Array(size * size);
  const isFunction = new Uint8Array(size * size);

  const setFunctionModule = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = y * size + x;
    modules[idx] = dark ? 1 : 0;
    isFunction[idx] = 1;
  };

  const drawFinder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunctionModule(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  };

  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  // Timing patterns
  for (let i = 0; i < size; i++) {
    if (!isFunction[6 * size + i]) setFunctionModule(i, 6, i % 2 === 0);
    if (!isFunction[i * size + 6]) setFunctionModule(6, i, i % 2 === 0);
  }

  // Alignment patterns
  const coords = spec.alignCoords;
  for (let i = 0; i < coords.length; i++) {
    for (let j = 0; j < coords.length; j++) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === coords.length - 1) ||
        (i === coords.length - 1 && j === 0)
      ) {
        continue;
      }
      const cx = coords[i]!;
      const cy = coords[j]!;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFunctionModule(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Dark module & reserve format info areas
  setFunctionModule(8, 4 * version + 9, true);
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      if (!isFunction[8 * size + i]) setFunctionModule(i, 8, false);
      if (!isFunction[i * size + 8]) setFunctionModule(8, i, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunctionModule(size - 1 - i, 8, false);
    if (i < 7) setFunctionModule(8, size - 1 - i, false);
  }

  // Version info (V >= 7)
  if (version >= 7) {
    const vBits = computeVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunctionModule(b, a, bit);
      setFunctionModule(a, b, bit);
    }
  }

  // Zigzag data placement + Mask 0 ((x + y) % 2 === 0)
  let bitIdx = 0;
  const totalBits = finalCodewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const upward = ((size - 1 - (right > 6 ? right : right + 1)) & 2) === 0;
      const y = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const idx = y * size + x;
        if (isFunction[idx]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const byte = finalCodewords[bitIdx >>> 3]!;
          dark = ((byte >>> (7 - (bitIdx & 7))) & 1) !== 0;
          bitIdx++;
        }
        if ((x + y) % 2 === 0) dark = !dark;
        modules[idx] = dark ? 1 : 0;
      }
    }
  }

  // Write Format Information for Level L + Mask 0
  const fmt = computeFormatBitsL(0);
  for (let i = 0; i <= 5; i++) setFunctionModule(8, i, ((fmt >>> i) & 1) !== 0);
  setFunctionModule(8, 7, ((fmt >>> 6) & 1) !== 0);
  setFunctionModule(8, 8, ((fmt >>> 7) & 1) !== 0);
  setFunctionModule(7, 8, ((fmt >>> 8) & 1) !== 0);
  for (let i = 9; i < 15; i++) setFunctionModule(14 - i, 8, ((fmt >>> i) & 1) !== 0);

  for (let i = 0; i < 8; i++) setFunctionModule(size - 1 - i, 8, ((fmt >>> i) & 1) !== 0);
  for (let i = 8; i < 15; i++) setFunctionModule(8, size - 15 + i, ((fmt >>> i) & 1) !== 0);

  return { size, modules };
}

export function buildQrSvgPath(text: string): { viewBoxSize: number; pathD: string } | null {
  const qr = encodeQrMatrix(text);
  if (!qr) return null;
  const { size, modules } = qr;
  const parts: string[] = [];
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (modules[y * size + x] === 1) {
        let run = 1;
        while (x + run < size && modules[y * size + x + run] === 1) {
          run++;
        }
        parts.push(`M${x} ${y}h${run}v1h-${run}z`);
        x += run;
      } else {
        x++;
      }
    }
  }
  return { viewBoxSize: size, pathD: parts.join('') };
}
