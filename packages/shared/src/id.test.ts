import { describe, expect, it } from 'vitest';
import {
  PB_ID_LENGTH,
  SORT_ORDER_STEP,
  generatePbId,
  isValidPbId,
  midpointOrder,
  rebalanceOrders,
} from './id.js';

describe('generatePbId & isValidPbId', () => {
  it('generates valid 15-character lowercase alphanumeric PocketBase IDs', () => {
    const generated = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const id = generatePbId();
      expect(id).toHaveLength(PB_ID_LENGTH);
      expect(id).toMatch(/^[a-z0-9]{15}$/);
      expect(isValidPbId(id)).toBe(true);
      generated.add(id);
    }
    // 500 IDs out of 36^15 space must all be unique
    expect(generated.size).toBe(500);
  });

  it('rejects invalid PocketBase ID formats', () => {
    expect(isValidPbId('')).toBe(false);
    expect(isValidPbId('short123')).toBe(false);
    expect(isValidPbId('toolong123456789')).toBe(false);
    expect(isValidPbId('UPPERCASE123456')).toBe(false);
    expect(isValidPbId('abc_def-1234567')).toBe(false);
    expect(isValidPbId('abc123def456789')).toBe(true);
  });
});

describe('midpointOrder', () => {
  it('returns default step when both neighbors are omitted', () => {
    expect(midpointOrder()).toBe(SORT_ORDER_STEP);
    expect(midpointOrder(undefined, undefined)).toBe(SORT_ORDER_STEP);
  });

  it('appends after prev when next is omitted', () => {
    expect(midpointOrder(1000)).toBe(1000 + SORT_ORDER_STEP);
    expect(midpointOrder(0, undefined)).toBe(SORT_ORDER_STEP);
    expect(midpointOrder(-500, undefined)).toBe(500);
  });

  it('prepends before next when prev is omitted (including zero and negative next)', () => {
    const beforePositive = midpointOrder(undefined, 1000);
    expect(beforePositive).toBeLessThan(1000);
    expect(beforePositive).toBe(0);

    const beforeZero = midpointOrder(undefined, 0);
    expect(beforeZero).toBeLessThan(0);
    expect(beforeZero).toBe(-SORT_ORDER_STEP);

    const beforeNegative = midpointOrder(undefined, -1000);
    expect(beforeNegative).toBeLessThan(-1000);
  });

  it('computes strict midpoint between prev and next across repeated insertions', () => {
    let low = 1000;
    const high = 2000;
    for (let i = 0; i < 30; i++) {
      const mid = midpointOrder(low, high);
      expect(mid).toBeGreaterThan(low);
      expect(mid).toBeLessThan(high);
      low = mid;
    }
  });

  it('handles reversed arguments and equal bounds gracefully', () => {
    expect(midpointOrder(2000, 1000)).toBe(1500);
    expect(midpointOrder(1500, 1500)).toBe(1500);
  });
});

describe('rebalanceOrders', () => {
  it('assigns clean strictly increasing sortOrder values without mutating input', () => {
    const items = [
      { id: 'a', sortOrder: 1000.0001 },
      { id: 'b', sortOrder: 1000.0002 },
      { id: 'c', sortOrder: 1000.0003 },
    ];

    const rebalanced = rebalanceOrders(items);
    expect(rebalanced.map((x) => x.sortOrder)).toEqual([1000, 2000, 3000]);
    expect(items[0]?.sortOrder).toBe(1000.0001);
  });
});
