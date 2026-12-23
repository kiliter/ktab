import React, { useEffect, useRef } from 'react';

interface Props {
  /** Increments on group switch or sync pulse to trigger a directional meteor gust */
  burstKey?: number;
  /** +1 = switching right, -1 = switching left */
  burstDirection?: 1 | -1;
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
  color: string;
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

const GOLD_PALETTE = [
  'rgba(218, 178, 96, ALPHA)',  // Rich champagne gold
  'rgba(246, 224, 168, ALPHA)', // Bright sunlit foil
  'rgba(255, 252, 242, ALPHA)', // Crystal white sparkle
  'rgba(184, 140, 62, ALPHA)',  // Warm antique bronze
];

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  const inner = r * 0.26;
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : inner;
    const angle = (i * Math.PI) / 4;
    const px = Math.cos(angle) * rad;
    const py = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.62, 0);
  ctx.lineTo(0, r);
  ctx.lineTo(-r * 0.62, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Top-Layer Interactive Champagne-Gold & Crystal Particle System (z-[160], pointer-events-none).
 * - Crisp HiDPI (2x Retina) rendering with explicit CSS logical sizing (0px cursor offset)
 * - 0ms tight cursor tracking via tapered golden silk ribbon + luminous cursor star halo + interpolated stardust
 * - Crisp double-ring ripple + geometric starburst on click
 * - Ambient floating gold dust motes with gentle magnetic cursor attraction
 * - Directional meteor gust on group switch
 * Auto-pauses when tab is hidden (`visibilitychange`) for 0 background CPU usage.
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

      const resize = () => {
        width = window.innerWidth;
        height = window.innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
        toneIdx: i % GOLD_PALETTE.length,
      }));

      const trail: TrailNode[] = [];
      const sparks: SparkParticle[] = [];
      const ripples: RippleRing[] = [];
      const MAX_TRAIL = 22;
      const MAX_SPARKS = 160;

      // Exact live cursor state for 0ms tight lock-on
      const cursor = {
        x: -999,
        y: -999,
        active: false,
        lastMoveMs: 0,
        prevX: -999,
        prevY: -999,
      };

      const pushSpark = (p: SparkParticle) => {
        if (sparks.length >= MAX_SPARKS) {
          sparks.shift();
        }
        sparks.push(p);
      };

      spawnGustRef.current = (dir: 1 | -1) => {
        const count = 26;
        for (let i = 0; i < count; i++) {
          const fromRight = dir === 1;
          const startX = fromRight
            ? width * (0.55 + Math.random() * 0.45)
            : width * (Math.random() * 0.45);
          const startY = height * (0.12 + Math.random() * 0.76);
          const speed = 8 + Math.random() * 12;
          pushSpark({
            x: startX,
            y: startY,
            vx: fromRight ? -speed : speed,
            vy: (Math.random() - 0.5) * 1.4,
            size: 2.4 + Math.random() * 3.4,
            life: 0,
            maxLife: 24 + Math.random() * 18,
            shape: i % 3 === 0 ? 'star' : 'streak',
            color: GOLD_PALETTE[i % GOLD_PALETTE.length],
            rotation: Math.random() * Math.PI,
            vr: (Math.random() - 0.5) * 0.16,
          });
        }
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

        // Always append current exact cursor coordinate to ribbon trail for 0ms lock
        if (dist >= 2) {
          trail.push({ x, y, life: 0, maxLife: 16 });
          if (trail.length > MAX_TRAIL) {
            trail.shift();
          }
        }

        // Interpolate stardust along fast mouse sweeps so there are NEVER gaps
        const step = 11;
        const emitCount = Math.min(6, Math.floor(dist / step));
        if (emitCount > 0) {
          for (let i = 1; i <= emitCount; i++) {
            const ratio = i / emitCount;
            const px = cursor.prevX + dx * ratio + (Math.random() - 0.5) * 6;
            const py = cursor.prevY + dy * ratio + (Math.random() - 0.5) * 6;
            pushSpark({
              x: px,
              y: py,
              vx: (dx / Math.max(dist, 1)) * 0.45 + (Math.random() - 0.5) * 0.9,
              vy: (dy / Math.max(dist, 1)) * 0.45 - 0.25 + (Math.random() - 0.5) * 0.9,
              size: 1.9 + Math.random() * 2.8,
              life: 0,
              maxLife: 20 + Math.random() * 14,
              shape: i % 2 === 0 ? 'star' : 'diamond',
              color: GOLD_PALETTE[Math.floor(Math.random() * GOLD_PALETTE.length)],
              rotation: Math.random() * Math.PI,
              vr: (Math.random() - 0.5) * 0.16,
            });
          }
          cursor.prevX = x;
          cursor.prevY = y;
        }
      };

      const onPointerLeave = () => {
        cursor.active = false;
        cursor.prevX = -999;
        cursor.prevY = -999;
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0) return;
        const x = e.clientX;
        const y = e.clientY;
        cursor.x = x;
        cursor.y = y;
        cursor.active = true;
        cursor.lastMoveMs = performance.now();

        if (ripples.length >= 8) ripples.splice(0, 2);
        ripples.push(
          { x, y, maxRadius: 48, life: 0, maxLife: 24, delay: 0 },
          { x, y, maxRadius: 68, life: 0, maxLife: 28, delay: 4 }
        );

        const burstCount = 14;
        for (let i = 0; i < burstCount; i++) {
          const angle = (Math.PI * 2 * i) / burstCount + (Math.random() - 0.5) * 0.28;
          const speed = 2.0 + Math.random() * 3.8;
          pushSpark({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 0.3,
            size: 2.4 + Math.random() * 3.2,
            life: 0,
            maxLife: 22 + Math.random() * 14,
            shape: i % 2 === 0 ? 'star' : 'diamond',
            color: GOLD_PALETTE[i % GOLD_PALETTE.length],
            rotation: angle,
            vr: (Math.random() - 0.5) * 0.22,
          });
        }
      };

      let rafId = 0;
      let paused = document.hidden;

      const render = (now: number) => {
        if (paused) return;
        ctx.clearRect(0, 0, width, height);

        // 1. Subtle ambient drifting gold motes
        for (let i = 0; i < motes.length; i++) {
          const m = motes[i];
          m.phase += m.phaseSpeed;
          m.x += m.vx + Math.sin(m.phase) * 0.16;
          m.y += m.vy;

          if (m.y < -12) {
            m.y = height + 12;
            m.x = Math.random() * width;
          }
          if (m.x < -12) m.x = width + 12;
          if (m.x > width + 12) m.x = -12;

          // Gentle magnetic attraction when cursor passes near a mote
          if (cursor.active) {
            const dx = cursor.x - m.x;
            const dy = cursor.y - m.y;
            const d2 = dx * dx + dy * dy;
            if (d2 > 160 && d2 < 22500) {
              const d = Math.sqrt(d2);
              const pull = (1 - d / 150) * 0.32;
              m.x += (dx / d) * pull;
              m.y += (dy / d) * pull;
            }
          }

          const twinkle = 0.2 + 0.34 * (0.5 + 0.5 * Math.sin(m.phase * 1.4));
          ctx.fillStyle = GOLD_PALETTE[m.toneIdx].replace('ALPHA', twinkle.toFixed(3));

          if (m.shape === 'star') {
            drawFourPointStar(ctx, m.x, m.y, m.size * 1.4, m.phase * 0.35);
          } else if (m.shape === 'diamond') {
            drawDiamond(ctx, m.x, m.y, m.size * 1.2, m.phase * 0.25);
          } else {
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.size * 0.68, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 2. Tight 0ms tapered champagne-gold silk cursor ribbon
        for (let i = trail.length - 1; i >= 0; i--) {
          trail[i].life += 1;
          if (trail[i].life >= trail[i].maxLife) {
            trail.splice(i, 1);
          }
        }
        if (trail.length >= 2) {
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (let i = 1; i < trail.length; i++) {
            const p0 = trail[i - 1];
            const p1 = trail[i];
            const progress = i / trail.length;
            const fade = Math.max(0, 1 - p1.life / p1.maxLife);
            const alpha = progress * fade * 0.62;
            if (alpha <= 0.01) continue;

            ctx.strokeStyle = `rgba(218, 178, 96, ${alpha.toFixed(3)})`;
            ctx.lineWidth = Math.max(0.6, progress * 2.4 * fade);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
        }

        // Crisp luminous micro-star halo tightly locked to cursor tip while moving
        if (cursor.active && now - cursor.lastMoveMs < 360) {
          const tipFade = Math.max(0, 1 - (now - cursor.lastMoveMs) / 360);
          const grad = ctx.createRadialGradient(cursor.x, cursor.y, 0, cursor.x, cursor.y, 18);
          grad.addColorStop(0, `rgba(255, 250, 232, ${(0.55 * tipFade).toFixed(3)})`);
          grad.addColorStop(0.45, `rgba(218, 178, 96, ${(0.28 * tipFade).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(218, 178, 96, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cursor.x, cursor.y, 18, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = `rgba(255, 248, 224, ${(0.88 * tipFade).toFixed(3)})`;
          drawFourPointStar(ctx, cursor.x, cursor.y, 5.2 * (0.6 + 0.4 * tipFade), now * 0.004);
        }

        // 3. Click double expanding gold hairline ripples
        for (let i = ripples.length - 1; i >= 0; i--) {
          const r = ripples[i];
          if (r.delay > 0) {
            r.delay -= 1;
            continue;
          }
          r.life += 1;
          if (r.life >= r.maxLife) {
            ripples.splice(i, 1);
            continue;
          }
          const t = r.life / r.maxLife;
          const easeOut = 1 - Math.pow(1 - t, 3);
          const curRadius = 5 + (r.maxRadius - 5) * easeOut;
          const alpha = (1 - t) * 0.62;

          ctx.strokeStyle = `rgba(212, 172, 92, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 1.35 * (1 - t * 0.55);
          ctx.beginPath();
          ctx.arc(r.x, r.y, curRadius, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 4. Interactive sparks (interpolated trail, click starburst, tab-switch meteors)
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          s.life += 1;
          if (s.life >= s.maxLife) {
            sparks.splice(i, 1);
            continue;
          }
          const t = s.life / s.maxLife;
          s.x += s.vx;
          s.y += s.vy;
          s.vx *= s.shape === 'streak' ? 0.96 : 0.92;
          s.vy = s.shape === 'streak' ? s.vy * 0.95 : s.vy * 0.92 + 0.025;
          s.rotation += s.vr;

          const alpha = Math.sin((1 - t) * Math.PI * 0.5) * 0.92;
          const curSize = s.size * (1 - t * 0.48);

          if (s.shape === 'streak') {
            ctx.strokeStyle = s.color.replace('ALPHA', alpha.toFixed(3));
            ctx.lineWidth = Math.max(1.1, curSize * 0.5);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(s.x - s.vx * 2.8, s.y - s.vy * 2.8);
            ctx.stroke();
          } else {
            ctx.fillStyle = s.color.replace('ALPHA', alpha.toFixed(3));
            if (s.shape === 'star') {
              drawFourPointStar(ctx, s.x, s.y, curSize * 1.5, s.rotation);
            } else if (s.shape === 'diamond') {
              drawDiamond(ctx, s.x, s.y, curSize * 1.25, s.rotation);
            } else {
              ctx.beginPath();
              ctx.arc(s.x, s.y, curSize * 0.72, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        rafId = window.requestAnimationFrame(render);
      };

      const onVisibility = () => {
        paused = document.hidden;
        if (!paused) {
          window.cancelAnimationFrame(rafId);
          rafId = window.requestAnimationFrame(render);
        }
      };

      window.addEventListener('resize', resize, { passive: true });
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerdown', onPointerDown, { passive: true });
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
