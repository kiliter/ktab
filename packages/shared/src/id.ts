/** PocketBase 默认记录 ID 长度 */
export const PB_ID_LENGTH = 15;

/** PocketBase 兼容的 36 字符小写字母 + 数字字符集 */
export const PB_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** 分数索引默认间隔步长 */
export const SORT_ORDER_STEP = 1000;

const PB_ID_REGEX = /^[a-z0-9]{15}$/;

interface MinimalCrypto {
  getRandomValues?: (array: Uint8Array) => Uint8Array;
}

function getCrypto(): MinimalCrypto | undefined {
  return (globalThis as { crypto?: MinimalCrypto }).crypto;
}

/**
 * 生成 15 位小写字母数字 PocketBase 兼容 ID (`[a-z0-9]{15}`)
 * 优先使用 Web Crypto `getRandomValues` + 拒绝采样确保均匀分布，无 DOM 依赖
 */
export function generatePbId(): string {
  const alphabetLen = PB_ID_ALPHABET.length; // 36
  // 256 - (256 % 36) = 252，丢弃 >= 252 的字节以消除取模偏差
  const maxValidByte = 256 - (256 % alphabetLen);
  const cryptoApi = getCrypto();

  if (cryptoApi?.getRandomValues) {
    const chars: string[] = [];
    const buf = new Uint8Array(PB_ID_LENGTH * 2);

    while (chars.length < PB_ID_LENGTH) {
      cryptoApi.getRandomValues(buf);
      for (let i = 0; i < buf.length && chars.length < PB_ID_LENGTH; i++) {
        const byte = buf[i]!;
        if (byte < maxValidByte) {
          chars.push(PB_ID_ALPHABET[byte % alphabetLen]!);
        }
      }
    }
    return chars.join('');
  }

  let fallback = '';
  for (let i = 0; i < PB_ID_LENGTH; i++) {
    fallback += PB_ID_ALPHABET[Math.floor(Math.random() * alphabetLen)]!;
  }
  return fallback;
}

/**
 * 校验字符串是否为合法的 15 位 PocketBase ID
 */
export function isValidPbId(id: string): boolean {
  return PB_ID_REGEX.test(id);
}

/**
 * 分数索引排序值计算：在 `prev` 与 `next` 之间生成新的 `sortOrder`
 * - 均为空：返回初始步长 `1000`
 * - 仅提供 `prev`（尾部追加）：返回 `prev + 1000`
 * - 仅提供 `next`（头部插入）：返回 `next - 1000`
 * - 两者均提供：返回中点 `low + (high - low) / 2`
 */
export function midpointOrder(prev?: number, next?: number): number {
  const hasPrev = typeof prev === 'number' && Number.isFinite(prev);
  const hasNext = typeof next === 'number' && Number.isFinite(next);

  if (!hasPrev && !hasNext) {
    return SORT_ORDER_STEP;
  }
  if (hasPrev && !hasNext) {
    return prev + SORT_ORDER_STEP;
  }
  if (!hasPrev && hasNext) {
    return next - SORT_ORDER_STEP;
  }

  const low = Math.min(prev!, next!);
  const high = Math.max(prev!, next!);
  if (low === high) {
    return low;
  }
  return low + (high - low) / 2;
}

/**
 * 当密集插队导致相邻元素精度过小时，纯函数重新均匀分配 `sortOrder`
 */
export function rebalanceOrders<T extends { sortOrder: number }>(
  items: readonly T[],
  step: number = SORT_ORDER_STEP
): T[] {
  return items.map((item, idx) => ({
    ...item,
    sortOrder: (idx + 1) * step,
  }));
}
