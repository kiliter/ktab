import React, { useEffect, useRef } from 'react';

interface Props {
  /** Increments on group switch or sync pulse to trigger a directional meteor gust */
  burstKey?: number;
  /** +1 = switching right, -1 = switching left */
  burstDirection?: 1 | -1;
}

export const GOLD_BURST_EVENT = 'ktab:gold-burst';

export function emitGoldStarburst(x: number, y: number): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ x: number; y: number }>(GOLD_BURST_EVENT, {
      detail: { x, y },
    })
  );
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  phaseSpeed: number;
  shape: 'dot' | 'diamond' | 'star';
  toneIdx: number;
}

interface TrailNode {
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  shape: 'dot' | 'diamond' | 'star' | 'streak';
  toneIdx: number;
  rotation: number;
  vr: number;
}

interface RippleRing {
  x: number;
  y: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  delay: number;
}

// 静态 RGB 色值常量，配合 ctx.globalAlpha 实现渲染循环 0 字符串分配与 0 CSS 颜色重解析
const GOLD_SOLID = [
  'rgb(218, 178, 96)',  // Rich champagne gold
  'rgb(246, 224, 168)', // Bright sunlit foil
  'rgb(255, 252, 242)', // Crystal white sparkle
  'rgb(184, 140, 62)',  // Warm antique bronze
] as const;

const RIBBON_STROKE = 'rgb(218, 178, 96)';
const CURSOR_STAR_FILL = 'rgb(255, 248, 224)';
const RIPPLE_STROKE = 'rgb(212, 172, 92)';
const CURSOR_HALO_RADIUS = 18;
const STAR_INNER_DIAG = 0.26 * Math.SQRT1_2;

/**
 * 预烘焙 2x Retina 光标尖端径向光晕贴图，彻底消除每帧实时 ctx.createRadialGradient 开销
 */
function createCursorHaloSprite(dpr: number): HTMLCanvasElement {
  const r = CURSOR_HALO_RADIUS;
  const sprite = document.createElement('canvas');
  sprite.width = Math.max(1, Math.ceil(r * 2 * dpr));
  sprite.height = Math.max(1, Math.ceil(r * 2 * dpr));
  const sctx = sprite.getContext('2d');
  if (sctx) {
    sctx.scale(dpr, dpr);
    const grad = sctx.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0, 'rgba(255, 250, 232, 0.55)');
    grad.addColorStop(0.45, 'rgba(218, 178, 96, 0.28)');
    grad.addColorStop(1, 'rgba(218, 178, 96, 0)');
    sctx.fillStyle = grad;
    sctx.beginPath();
    sctx.arc(r, r, r, 0, Math.PI * 2);
    sctx.fill();
  }
  return sprite;
}

/**
 * 零 ctx.save()/restore()、单次三角函数的极速四角星矢量绘制（100% 像素等价）
 */
function drawFourPointStarFast(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number
) {
  const c = Math.cos(rot) * r;
  const s = Math.sin(rot) * r;
  const ic = (c - s) * STAR_INNER_DIAG;
  const is = (s + c) * STAR_INNER_DIAG;

  ctx.beginPath();
  ctx.moveTo(x + c, y + s);
  ctx.lineTo(x + ic, y + is);
  ctx.lineTo(x - s, y + c);
  ctx.lineTo(x - is, y + ic);
  ctx.lineTo(x - c, y - s);
  ctx.lineTo(x - ic, y - is);
  ctx.lineTo(x + s, y - c);
  ctx.lineTo(x + is, y - ic);
  ctx.closePath();
  ctx.fill();
}

/**
 * 零 ctx.save()/restore() 的极速旋转菱形绘制
 */
function drawDiamondFast(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number
) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const rx = r * 0.62;
  // 局部顶点: (0, -r), (rx, 0), (0, r), (-rx, 0)
  const topX = s * r;
  const topY = -c * r;
  const rightX = c * rx;
  const rightY = s * rx;

  ctx.beginPath();
  ctx.moveTo(x + topX, y + topY);
  ctx.lineTo(x + rightX, y + rightY);
  ctx.lineTo(x - topX, y - topY);
  ctx.lineTo(x - rightX, y - rightY);
  ctx.closePath();
  ctx.fill();
}

/**
 * Top-Layer Interactive Champagne-Gold & Crystal Particle System (z-[160], pointer-events-none).
 * - Crisp HiDPI (2x Retina) rendering with explicit CSS logical sizing (0px cursor offset)
 * - 0ms tight cursor tracking via tapered golden silk ribbon + pre-baked cursor star halo + interpolated stardust
 * - Crisp double-ring ripple + geometric starburst on click
 * - Ambient floating gold dust motes with gentle magnetic cursor attraction
 * - Directional meteor gust on group switch
 * - Zero-allocation object pools, dirty-rect partial clear, 30fps idle / instant 120fps interactive scheduling,
 *   and `visibilitychange` background pause.
 */
export const GoldParticleCanvas: React.FC<Props> = React.memo(
  ({ burstKey = 0, burstDirection = 1 }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const spawnGustRef = useRef<((dir: 1 | -1) => void) | null>(null);
    const prevBurstKeyRef = useRef(burstKey);

    useEffect(() => {
      if (burstKey === prevBurstKeyRef.current) return;
      prevBurstKeyRef.current = burstKey;
      spawnGustRef.current?.(burstDirection);
    }, [burstKey, burstDirection]);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reducedMotion) return;

      let width = window.innerWidth;
      let height = window.innerHeight;
      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      let haloSprite = createCursorHaloSprite(dpr);

      // 脏矩形包围盒（初始化为全屏，确保首帧或 resize 后彻底擦净）
      let dirtyMinX = 0;
      let dirtyMinY = 0;
      let dirtyMaxX = width;
      let dirtyMaxY = height;

      const expandDirty = (x: number, y: number, pad: number) => {
        const x0 = x - pad;
        const y0 = y - pad;
        const x1 = x + pad;
        const y1 = y + pad;
        if (x0 < dirtyMinX) dirtyMinX = x0 < 0 ? 0 : Math.floor(x0);
        if (y0 < dirtyMinY) dirtyMinY = y0 < 0 ? 0 : Math.floor(y0);
        if (x1 > dirtyMaxX) dirtyMaxX = x1 > width ? width : Math.ceil(x1);
        if (y1 > dirtyMaxY) dirtyMaxY = y1 > height ? height : Math.ceil(y1);
      };

      const expandDirtySegment = (
        x0: number,
        y0: number,
        x1: number,
        y1: number,
        pad: number
      ) => {
        const minX = (x0 < x1 ? x0 : x1) - pad;
        const minY = (y0 < y1 ? y0 : y1) - pad;
        const maxX = (x0 > x1 ? x0 : x1) + pad;
        const maxY = (y0 > y1 ? y0 : y1) + pad;
        if (minX < dirtyMinX) dirtyMinX = minX < 0 ? 0 : Math.floor(minX);
        if (minY < dirtyMinY) dirtyMinY = minY < 0 ? 0 : Math.floor(minY);
        if (maxX > dirtyMaxX) dirtyMaxX = maxX > width ? width : Math.ceil(maxX);
        if (maxY > dirtyMaxY) dirtyMaxY = maxY > height ? height : Math.ceil(maxY);
      };

      const resize = () => {
        width = window.innerWidth;
        height = window.innerHeight;
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        if (nextDpr !== dpr) {
          dpr = nextDpr;
          haloSprite = createCursorHaloSprite(dpr);
        }
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        dirtyMinX = 0;
        dirtyMinY = 0;
        dirtyMaxX = width;
        dirtyMaxY = height;
      };
      resize();

      const MOTE_COUNT = 26;
      const motes: AmbientMote[] = Array.from({ length: MOTE_COUNT }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.2,
        vy: -(0.12 + Math.random() * 0.28),
        size: 1.4 + Math.random() * 2.4,
        phase: Math.random() * Math.PI * 2,
        phaseSpeed: 0.015 + Math.random() * 0.02,
        shape: i % 4 === 0 ? 'star' : i % 2 === 0 ? 'diamond' : 'dot',
        toneIdx: i % GOLD_SOLID.length,
      }));

      // 预分配定长对象池，消除运行期 GC 与数组 splice/shift 搬移
      const MAX_TRAIL = 22;
      const trailPool: TrailNode[] = Array.from({ length: MAX_TRAIL }, () => ({
        x: 0,
        y: 0,
        life: 0,
        maxLife: 16,
      }));
      let trailCount = 0;

      const MAX_SPARKS = 160;
      const sparkPool: SparkParticle[] = Array.from({ length: MAX_SPARKS }, () => ({
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        life: 0,
        maxLife: 20,
        shape: 'star',
        toneIdx: 0,
        rotation: 0,
        vr: 0,
      }));
      let sparkCount = 0;
      let sparkEvictCursor = 0;

      const MAX_RIPPLES = 10;
      const ripplePool: RippleRing[] = Array.from({ length: MAX_RIPPLES }, () => ({
        x: 0,
        y: 0,
        maxRadius: 48,
        life: 0,
        maxLife: 24,
        delay: 0,
      }));
      let rippleCount = 0;

      const cursor = {
        x: -999,
        y: -999,
        active: false,
        lastMoveMs: 0,
        prevX: -999,
        prevY: -999,
      };

      let rafId = 0;
      let paused = document.hidden;
      let lastRenderMs = performance.now();
      let waitingIdleThrottle = false;

      const emitSpark = (
        x: number,
        y: number,
        vx: number,
        vy: number,
        size: number,
        maxLife: number,
        shape: SparkParticle['shape'],
        toneIdx: number,
        rotation: number,
        vr: number
      ) => {
        let slot: SparkParticle;
        if (sparkCount < MAX_SPARKS) {
          slot = sparkPool[sparkCount++];
        } else {
          slot = sparkPool[sparkEvictCursor];
          sparkEvictCursor = (sparkEvictCursor + 1) % MAX_SPARKS;
        }
        slot.x = x;
        slot.y = y;
        slot.vx = vx;
        slot.vy = vy;
        slot.size = size;
        slot.life = 0;
        slot.maxLife = maxLife;
        slot.shape = shape;
        slot.toneIdx = toneIdx;
        slot.rotation = rotation;
        slot.vr = vr;
      };

      const appendTrailNode = (x: number, y: number) => {
        if (trailCount < MAX_TRAIL) {
          const node = trailPool[trailCount++];
          node.x = x;
          node.y = y;
          node.life = 0;
          node.maxLife = 16;
        } else {
          // 回收最旧头部对象并移至尾部（零新对象分配）
          const recycled = trailPool[0];
          for (let i = 1; i < MAX_TRAIL; i++) {
            trailPool[i - 1] = trailPool[i];
          }
          recycled.x = x;
          recycled.y = y;
          recycled.life = 0;
          recycled.maxLife = 16;
          trailPool[MAX_TRAIL - 1] = recycled;
        }
      };

      const emitRipple = (
        x: number,
        y: number,
        maxRadius: number,
        maxLife: number,
        delay: number
      ) => {
        let slot: RippleRing;
        if (rippleCount < MAX_RIPPLES) {
          slot = ripplePool[rippleCount++];
        } else {
          slot = ripplePool[0];
          for (let i = 1; i < MAX_RIPPLES; i++) {
            ripplePool[i - 1] = ripplePool[i];
          }
          ripplePool[MAX_RIPPLES - 1] = slot;
        }
        slot.x = x;
        slot.y = y;
        slot.maxRadius = maxRadius;
        slot.life = 0;
        slot.maxLife = maxLife;
        slot.delay = delay;
      };

      const wakeUpInteractive = () => {
        if (!paused && waitingIdleThrottle) {
          waitingIdleThrottle = false;
        }
      };

      spawnGustRef.current = (dir: 1 | -1) => {
        const count = 26;
        const fromRight = dir === 1;
        for (let i = 0; i < count; i++) {
          const startX = fromRight
            ? width * (0.55 + Math.random() * 0.45)
            : width * (Math.random() * 0.45);
          const startY = height * (0.12 + Math.random() * 0.76);
          const speed = 8 + Math.random() * 12;
          emitSpark(
            startX,
            startY,
            fromRight ? -speed : speed,
            (Math.random() - 0.5) * 1.4,
            2.4 + Math.random() * 3.4,
            24 + Math.random() * 18,
            i % 3 === 0 ? 'star' : 'streak',
            i % GOLD_SOLID.length,
            Math.random() * Math.PI,
            (Math.random() - 0.5) * 0.16
          );
        }
        wakeUpInteractive();
      };

      const onPointerMove = (e: PointerEvent) => {
        const x = e.clientX;
        const y = e.clientY;
        const now = performance.now();

        if (!cursor.active || cursor.prevX < -500) {
          cursor.prevX = x;
          cursor.prevY = y;
        }

        const dx = x - cursor.prevX;
        const dy = y - cursor.prevY;
        const dist = Math.hypot(dx, dy);

        cursor.x = x;
        cursor.y = y;
        cursor.active = true;
        cursor.lastMoveMs = now;

        if (dist >= 2) {
          appendTrailNode(x, y);
        }

        const step = 11;
        const emitCount = Math.min(6, Math.floor(dist / step));
        if (emitCount > 0) {
          const invDist = 1 / Math.max(dist, 1);
          for (let i = 1; i <= emitCount; i++) {
            const ratio = i / emitCount;
            const px = cursor.prevX + dx * ratio + (Math.random() - 0.5) * 6;
            const py = cursor.prevY + dy * ratio + (Math.random() - 0.5) * 6;
            emitSpark(
              px,
              py,
              dx * invDist * 0.45 + (Math.random() - 0.5) * 0.9,
              dy * invDist * 0.45 - 0.25 + (Math.random() - 0.5) * 0.9,
              1.9 + Math.random() * 2.8,
              20 + Math.random() * 14,
              i % 2 === 0 ? 'star' : 'diamond',
              (Math.random() * GOLD_SOLID.length) | 0,
              Math.random() * Math.PI,
              (Math.random() - 0.5) * 0.16
            );
          }
          cursor.prevX = x;
          cursor.prevY = y;
        }
        wakeUpInteractive();
      };

      const onPointerLeave = () => {
        cursor.active = false;
        cursor.prevX = -999;
        cursor.prevY = -999;
      };

      const spawnStarburstAt = (x: number, y: number, count = 14) => {
        emitRipple(x, y, 48, 24, 0);
        emitRipple(x, y, 68, 28, 4);

        for (let i = 0; i < count; i++) {
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.28;
          const speed = 2.0 + Math.random() * 3.8;
          emitSpark(
            x,
            y,
            Math.cos(angle) * speed,
            Math.sin(angle) * speed - 0.3,
            2.4 + Math.random() * 3.2,
            22 + Math.random() * 14,
            i % 2 === 0 ? 'star' : 'diamond',
            i % GOLD_SOLID.length,
            angle,
            (Math.random() - 0.5) * 0.22
          );
        }
        wakeUpInteractive();
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0) return;
        const x = e.clientX;
        const y = e.clientY;
        cursor.x = x;
        cursor.y = y;
        cursor.active = true;
        cursor.lastMoveMs = performance.now();
        spawnStarburstAt(x, y, 14);
      };

      const onCustomBurst = (ev: Event) => {
        const detail = (ev as CustomEvent<{ x?: number; y?: number }>).detail;
        if (
          detail &&
          typeof detail.x === 'number' &&
          typeof detail.y === 'number' &&
          Number.isFinite(detail.x) &&
          Number.isFinite(detail.y)
        ) {
          spawnStarburstAt(detail.x, detail.y, 20);
        }
      };

      const render = (now: number) => {
        if (paused) return;

        const isInteractive =
          (cursor.active && now - cursor.lastMoveMs < 380) ||
          trailCount > 0 ||
          rippleCount > 0 ||
          sparkCount > 0;

        // 空闲态（仅极慢漂浮金尘）节流至 ~30fps，交互态 0ms 满帧 60/120fps
        const elapsed = now - lastRenderMs;
        if (!isInteractive && elapsed < 32) {
          waitingIdleThrottle = true;
          rafId = window.requestAnimationFrame(render);
          return;
        }
        waitingIdleThrottle = false;
        const dt = Math.min(2.4, Math.max(0.5, elapsed / 16.667));
        lastRenderMs = now;

        // 仅擦除上一帧实际绘制过的脏矩形包围盒
        if (dirtyMaxX > dirtyMinX && dirtyMaxY > dirtyMinY) {
          ctx.clearRect(
            dirtyMinX,
            dirtyMinY,
            dirtyMaxX - dirtyMinX,
            dirtyMaxY - dirtyMinY
          );
        }
        dirtyMinX = width;
        dirtyMinY = height;
        dirtyMaxX = 0;
        dirtyMaxY = 0;

        // 1. Subtle ambient drifting gold motes
        for (let i = 0; i < motes.length; i++) {
          const m = motes[i];
          m.phase += m.phaseSpeed * dt;
          m.x += (m.vx + Math.sin(m.phase) * 0.16) * dt;
          m.y += m.vy * dt;

          if (m.y < -12) {
            m.y = height + 12;
            m.x = Math.random() * width;
          }
          if (m.x < -12) m.x = width + 12;
          if (m.x > width + 12) m.x = -12;

          if (cursor.active) {
            const dx = cursor.x - m.x;
            const dy = cursor.y - m.y;
            const d2 = dx * dx + dy * dy;
            if (d2 > 160 && d2 < 22500) {
              const d = Math.sqrt(d2);
              const pull = (1 - d / 150) * 0.32 * dt;
              m.x += (dx / d) * pull;
              m.y += (dy / d) * pull;
            }
          }

          const twinkle = 0.2 + 0.34 * (0.5 + 0.5 * Math.sin(m.phase * 1.4));
          ctx.fillStyle = GOLD_SOLID[m.toneIdx];
          ctx.globalAlpha = twinkle;

          if (m.shape === 'star') {
            const r = m.size * 1.4;
            drawFourPointStarFast(ctx, m.x, m.y, r, m.phase * 0.35);
            expandDirty(m.x, m.y, r + 2);
          } else if (m.shape === 'diamond') {
            const r = m.size * 1.2;
            drawDiamondFast(ctx, m.x, m.y, r, m.phase * 0.25);
            expandDirty(m.x, m.y, r + 2);
          } else {
            const r = m.size * 0.68;
            ctx.beginPath();
            ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
            ctx.fill();
            expandDirty(m.x, m.y, r + 2);
          }
        }

        // 2. Tight 0ms tapered champagne-gold silk cursor ribbon
        if (trailCount > 0) {
          let writeIdx = 0;
          for (let i = 0; i < trailCount; i++) {
            const node = trailPool[i];
            node.life += dt;
            if (node.life < node.maxLife) {
              if (writeIdx !== i) {
                const tmp = trailPool[writeIdx];
                trailPool[writeIdx] = node;
                trailPool[i] = tmp;
              }
              writeIdx++;
            }
          }
          trailCount = writeIdx;
        }

        if (trailCount >= 2) {
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = RIBBON_STROKE;
          for (let i = 1; i < trailCount; i++) {
            const p0 = trailPool[i - 1];
            const p1 = trailPool[i];
            const progress = i / trailCount;
            const fade = Math.max(0, 1 - p1.life / p1.maxLife);
            const alpha = progress * fade * 0.62;
            if (alpha <= 0.01) continue;

            const lw = Math.max(0.6, progress * 2.4 * fade);
            ctx.globalAlpha = alpha;
            ctx.lineWidth = lw;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
            expandDirtySegment(p0.x, p0.y, p1.x, p1.y, lw + 2);
          }
        }

        // Crisp luminous micro-star halo tightly locked to cursor tip while moving (pre-baked 2x Sprite)
        if (cursor.active && now - cursor.lastMoveMs < 360) {
          const tipFade = Math.max(0, 1 - (now - cursor.lastMoveMs) / 360);
          ctx.globalAlpha = tipFade;
          ctx.drawImage(
            haloSprite,
            cursor.x - CURSOR_HALO_RADIUS,
            cursor.y - CURSOR_HALO_RADIUS,
            CURSOR_HALO_RADIUS * 2,
            CURSOR_HALO_RADIUS * 2
          );

          ctx.fillStyle = CURSOR_STAR_FILL;
          ctx.globalAlpha = 0.88 * tipFade;
          drawFourPointStarFast(
            ctx,
            cursor.x,
            cursor.y,
            5.2 * (0.6 + 0.4 * tipFade),
            now * 0.004
          );
          expandDirty(cursor.x, cursor.y, CURSOR_HALO_RADIUS + 2);
        }

        // 3. Click double expanding gold hairline ripples
        if (rippleCount > 0) {
          ctx.strokeStyle = RIPPLE_STROKE;
          for (let i = rippleCount - 1; i >= 0; i--) {
            const r = ripplePool[i];
            if (r.delay > 0) {
              r.delay -= dt;
              continue;
            }
            r.life += dt;
            if (r.life >= r.maxLife) {
              const lastIdx = --rippleCount;
              if (i !== lastIdx) {
                ripplePool[i] = ripplePool[lastIdx];
                ripplePool[lastIdx] = r;
              }
              continue;
            }
            const t = r.life / r.maxLife;
            const invT = 1 - t;
            const easeOut = 1 - invT * invT * invT;
            const curRadius = 5 + (r.maxRadius - 5) * easeOut;
            const lw = 1.35 * (1 - t * 0.55);

            ctx.globalAlpha = invT * 0.62;
            ctx.lineWidth = lw;
            ctx.beginPath();
            ctx.arc(r.x, r.y, curRadius, 0, Math.PI * 2);
            ctx.stroke();
            expandDirty(r.x, r.y, curRadius + lw + 2);
          }
        }

        // 4. Interactive sparks (interpolated trail, click starburst, tab-switch meteors)
        if (sparkCount > 0) {
          ctx.lineCap = 'round';
          const dragStreak = Math.pow(0.96, dt);
          const dragStreakY = Math.pow(0.95, dt);
          const dragSpark = Math.pow(0.92, dt);

          for (let i = sparkCount - 1; i >= 0; i--) {
            const s = sparkPool[i];
            s.life += dt;
            if (s.life >= s.maxLife) {
              const lastIdx = --sparkCount;
              if (i !== lastIdx) {
                sparkPool[i] = sparkPool[lastIdx];
                sparkPool[lastIdx] = s;
              }
              continue;
            }
            const t = s.life / s.maxLife;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            if (s.shape === 'streak') {
              s.vx *= dragStreak;
              s.vy *= dragStreakY;
            } else {
              s.vx *= dragSpark;
              s.vy = s.vy * dragSpark + 0.025 * dt;
            }
            s.rotation += s.vr * dt;

            const alpha = Math.sin((1 - t) * Math.PI * 0.5) * 0.92;
            const curSize = s.size * (1 - t * 0.48);
            ctx.globalAlpha = alpha;

            if (s.shape === 'streak') {
              const lw = Math.max(1.1, curSize * 0.5);
              const tailX = s.x - s.vx * 2.8;
              const tailY = s.y - s.vy * 2.8;
              ctx.strokeStyle = GOLD_SOLID[s.toneIdx];
              ctx.lineWidth = lw;
              ctx.beginPath();
              ctx.moveTo(s.x, s.y);
              ctx.lineTo(tailX, tailY);
              ctx.stroke();
              expandDirtySegment(s.x, s.y, tailX, tailY, lw + 2);
            } else {
              ctx.fillStyle = GOLD_SOLID[s.toneIdx];
              if (s.shape === 'star') {
                const rad = curSize * 1.5;
                drawFourPointStarFast(ctx, s.x, s.y, rad, s.rotation);
                expandDirty(s.x, s.y, rad + 2);
              } else if (s.shape === 'diamond') {
                const rad = curSize * 1.25;
                drawDiamondFast(ctx, s.x, s.y, rad, s.rotation);
                expandDirty(s.x, s.y, rad + 2);
              } else {
                const rad = curSize * 0.72;
                ctx.beginPath();
                ctx.arc(s.x, s.y, rad, 0, Math.PI * 2);
                ctx.fill();
                expandDirty(s.x, s.y, rad + 2);
              }
            }
          }
        }

        ctx.globalAlpha = 1;
        rafId = window.requestAnimationFrame(render);
      };

      const onVisibility = () => {
        paused = document.hidden;
        if (!paused) {
          lastRenderMs = performance.now();
          window.cancelAnimationFrame(rafId);
          rafId = window.requestAnimationFrame(render);
        }
      };

      window.addEventListener('resize', resize, { passive: true });
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerdown', onPointerDown, { passive: true });
      window.addEventListener(GOLD_BURST_EVENT, onCustomBurst);
      document.addEventListener('pointerleave', onPointerLeave, { passive: true });
      document.addEventListener('visibilitychange', onVisibility);

      if (!paused) {
        rafId = window.requestAnimationFrame(render);
      }

      return () => {
        spawnGustRef.current = null;
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener(GOLD_BURST_EVENT, onCustomBurst);
        document.removeEventListener('pointerleave', onPointerLeave);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    }, []);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 w-screen h-screen z-[160] pointer-events-none select-none"
      />
    );
  }
);

GoldParticleCanvas.displayName = 'GoldParticleCanvas';
