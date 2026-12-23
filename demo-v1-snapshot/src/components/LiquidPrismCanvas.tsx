import React, { useEffect, useRef } from 'react';
import type { WallpaperPresetId } from '../types';

interface Props {
  preset: Exclude<WallpaperPresetId, 'custom'>;
  radarPulseKey: number;
}

interface SciFiPalette {
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  primaryRgb: [number, number, number];
  secondaryRgb: [number, number, number];
  accentRgb: [number, number, number];
  gridAlpha: number;
}

const PALETTES: Record<Exclude<WallpaperPresetId, 'custom'>, SciFiPalette> = {
  'prism-glacier': {
    bgTop: '#ECF2FC',
    bgMid: '#F5F8FF',
    bgBottom: '#E6F0FF',
    primaryRgb: [14, 165, 233], // Electric Cyan
    secondaryRgb: [79, 70, 229], // Hyper Indigo
    accentRgb: [236, 72, 153], // Holographic Magenta
    gridAlpha: 0.21,
  },
  'morning-peach': {
    bgTop: '#FFF3EB',
    bgMid: '#FFF9F5',
    bgBottom: '#F5EEFF',
    primaryRgb: [249, 115, 22],
    secondaryRgb: [168, 85, 247],
    accentRgb: [244, 63, 94],
    gridAlpha: 0.12,
  },
  'clear-mint': {
    bgTop: '#E6FBF6',
    bgMid: '#F3FEFB',
    bgBottom: '#E6F4FF',
    primaryRgb: [20, 184, 166],
    secondaryRgb: [14, 165, 233],
    accentRgb: [99, 102, 241],
    gridAlpha: 0.13,
  },
  'sunlit-horizon': {
    bgTop: '#DCEEFF',
    bgMid: '#EEF6FF',
    bgBottom: '#FFF4EB',
    primaryRgb: [37, 99, 235],
    secondaryRgb: [14, 165, 233],
    accentRgb: [245, 158, 11],
    gridAlpha: 0.13,
  },
  'pure-porcelain': {
    bgTop: '#EFF3F9',
    bgMid: '#F7F9FC',
    bgBottom: '#EAEFF7',
    primaryRgb: [51, 65, 85],
    secondaryRgb: [14, 165, 233],
    accentRgb: [99, 102, 241],
    gridAlpha: 0.11,
  },
};

// Golden ratio icosahedron vertices for genuine 3D holographic crystal projection
const PHI = (1 + Math.sqrt(5)) / 2;
const RAW_VERTS: Array<[number, number, number]> = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
];
const VERTS = RAW_VERTS.map(([x, y, z]) => {
  const len = Math.hypot(x, y, z);
  return [x / len, y / len, z / len] as [number, number, number];
});
const EDGES: Array<[number, number]> = [];
for (let i = 0; i < VERTS.length; i++) {
  for (let j = i + 1; j < VERTS.length; j++) {
    const d = Math.hypot(
      VERTS[i][0] - VERTS[j][0],
      VERTS[i][1] - VERTS[j][1],
      VERTS[i][2] - VERTS[j][2]
    );
    if (d < 1.15) EDGES.push([i, j]);
  }
}

function rgba(rgb: [number, number, number], a: number) {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
}

export const LiquidPrismCanvas: React.FC<Props> = ({ preset, radarPulseKey }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef({ x: 0.5, y: 0.35, tx: 0.5, ty: 0.35 });
  const radarRef = useRef<{ start: number } | null>(null);

  useEffect(() => {
    if (radarPulseKey > 0) {
      radarRef.current = { start: performance.now() };
    }
  }, [radarPulseKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pal = PALETTES[preset];
    let animId = 0;
    let width = 0;
    let height = 0;

    // Animated light packets gliding along 3D perspective floor grid
    const packets = Array.from({ length: 14 }, (_, i) => ({
      lane: (i % 9) - 4,
      z: (i / 14) * 1.0,
      speed: 0.14 + (i % 4) * 0.055,
      colorType: i % 3,
    }));

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const onMouseMove = (e: MouseEvent) => {
      pointerRef.current.tx = e.clientX / Math.max(window.innerWidth, 1);
      pointerRef.current.ty = e.clientY / Math.max(window.innerHeight, 1);
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const render = (now: number) => {
      const t = reducedMotion ? 0 : now * 0.001;
      const p = pointerRef.current;
      p.x += (p.tx - p.x) * 0.065;
      p.y += (p.ty - p.y) * 0.065;
      const parallaxX = (p.x - 0.5) * 42;
      const parallaxY = (p.y - 0.5) * 26;

      // 1. Crisp Platinum-Ice Daylight Base
      const bg = ctx.createLinearGradient(0, 0, width * 0.6, height);
      bg.addColorStop(0, pal.bgTop);
      bg.addColorStop(0.5, pal.bgMid);
      bg.addColorStop(1, pal.bgBottom);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // 2. Sculpted Luminous Halo Fields (high clarity, bright light mode)
      const g1 = ctx.createRadialGradient(
        width * 0.2 - parallaxX * 0.5,
        height * 0.16 - parallaxY * 0.5,
        0,
        width * 0.2,
        height * 0.16,
        width * 0.45
      );
      g1.addColorStop(0, rgba(pal.primaryRgb, 0.24));
      g1.addColorStop(0.6, rgba(pal.primaryRgb, 0.05));
      g1.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, width, height);

      const g2 = ctx.createRadialGradient(
        width * 0.82 + parallaxX * 0.4,
        height * 0.2 + parallaxY * 0.4,
        0,
        width * 0.82,
        height * 0.2,
        width * 0.44
      );
      g2.addColorStop(0, rgba(pal.secondaryRgb, 0.2));
      g2.addColorStop(0.55, rgba(pal.accentRgb, 0.08));
      g2.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, width, height);

      // 3. Real 3D Perspective Aerospace Telemetry Floor Grid
      const horizonY = height * 0.43 - parallaxY * 0.35;
      const vanishX = width * 0.5 - parallaxX * 0.8;

      ctx.save();
      // Subtle horizon glow seam
      const hGlow = ctx.createLinearGradient(0, horizonY - 28, 0, horizonY + 42);
      hGlow.addColorStop(0, 'rgba(255,255,255,0)');
      hGlow.addColorStop(0.5, rgba(pal.primaryRgb, 0.12));
      hGlow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hGlow;
      ctx.fillRect(0, horizonY - 28, width, 70);

      // Vertical receding perspective rays
      const laneCount = 16;
      for (let i = -laneCount; i <= laneCount; i++) {
        const bottomX = vanishX + i * (width * 0.115);
        const distFade = Math.max(0.03, 1 - Math.abs(i) / (laneCount + 1));
        const rayGrad = ctx.createLinearGradient(vanishX, horizonY, bottomX, height);
        rayGrad.addColorStop(0, rgba(pal.primaryRgb, 0));
        rayGrad.addColorStop(0.22, rgba(pal.primaryRgb, pal.gridAlpha * distFade));
        rayGrad.addColorStop(1, rgba(pal.secondaryRgb, pal.gridAlpha * 1.15 * distFade));
        ctx.strokeStyle = rayGrad;
        ctx.lineWidth = i === 0 ? 1.2 : 0.85;
        ctx.beginPath();
        ctx.moveTo(vanishX + i * 16, horizonY);
        ctx.lineTo(bottomX, height + 20);
        ctx.stroke();
      }

      // Horizontal depth rings gliding gently toward viewer
      const rows = 11;
      const scrollOffset = reducedMotion ? 0 : (t * 0.22) % 1;
      for (let r = 0; r < rows; r++) {
        const u = (r + scrollOffset) / rows;
        const depth = Math.pow(u, 2.25);
        const y = horizonY + depth * (height - horizonY + 30);
        const alpha = Math.sin(u * Math.PI) * pal.gridAlpha * 1.15;
        ctx.strokeStyle = rgba(pal.primaryRgb, alpha);
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Laser data packets racing along floor lanes
      for (const pkt of packets) {
        const z = reducedMotion ? pkt.z : (pkt.z + t * pkt.speed) % 1;
        const d1 = Math.pow(z, 2.25);
        const d0 = Math.pow(Math.max(0, z - 0.09), 2.25);
        const y1 = horizonY + d1 * (height - horizonY + 20);
        const y0 = horizonY + d0 * (height - horizonY + 20);
        const spread1 = pkt.lane * (16 + d1 * (width * 0.115 - 16));
        const spread0 = pkt.lane * (16 + d0 * (width * 0.115 - 16));
        const x1 = vanishX + spread1;
        const x0 = vanishX + spread0;
        const rgb =
          pkt.colorType === 0
            ? pal.primaryRgb
            : pkt.colorType === 1
            ? pal.secondaryRgb
            : pal.accentRgb;
        const fade = Math.sin(z * Math.PI);

        const pGrad = ctx.createLinearGradient(x0, y0, x1, y1);
        pGrad.addColorStop(0, rgba(rgb, 0));
        pGrad.addColorStop(1, rgba(rgb, 0.72 * fade));
        ctx.strokeStyle = pGrad;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.fillStyle = rgba(rgb, 0.9 * fade);
        ctx.beginPath();
        ctx.arc(x1, y1, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 4. Real 3D Rotating Holographic Crystal Polyhedron + Gyroscope behind Clock
      const cx = width * 0.5 - parallaxX * 0.45;
      const cy = Math.min(185, height * 0.21) - parallaxY * 0.35;
      const scale = Math.min(width, height) * 0.155;

      ctx.save();
      // Concentric aerospace gyroscope rings
      const drawEllipticRing = (
        rx: number,
        ry: number,
        rot: number,
        dashed: boolean,
        col: string
      ) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        if (dashed) ctx.setLineDash([4, 7]);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };

      drawEllipticRing(scale * 1.55, scale * 0.56, t * 0.12 - 0.18, true, rgba(pal.primaryRgb, 0.45));
      drawEllipticRing(scale * 1.92, scale * 0.72, -t * 0.08 + 0.15, false, rgba(pal.secondaryRgb, 0.3));
      drawEllipticRing(scale * 1.18, scale * 1.18, t * 0.06, true, rgba(pal.primaryRgb, 0.24));

      // Project 3D Icosahedron vertices with smooth mouse-influenced rotation
      const ax = t * 0.34 + (p.y - 0.5) * 1.1;
      const ay = t * 0.48 + (p.x - 0.5) * 1.4;
      const cosX = Math.cos(ax);
      const sinX = Math.sin(ax);
      const cosY = Math.cos(ay);
      const sinY = Math.sin(ay);

      const projected = VERTS.map(([vx, vy, vz]) => {
        // Rotate around Y then X
        const x1 = vx * cosY - vz * sinY;
        const z1 = vx * sinY + vz * cosY;
        const y2 = vy * cosX - z1 * sinX;
        const z2 = vy * sinX + z1 * cosX;
        const fov = 3.2 / (3.2 - z2);
        return {
          x: cx + x1 * scale * fov,
          y: cy + y2 * scale * fov,
          z: z2,
        };
      });

      // Draw translucent wireframe edges sorted by depth
      for (const [i, j] of EDGES) {
        const a = projected[i];
        const b = projected[j];
        const depthNorm = (a.z + b.z) * 0.25 + 0.5; // 0..1
        const edgeAlpha = 0.14 + depthNorm * 0.34;
        const eGrad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        eGrad.addColorStop(0, rgba(pal.primaryRgb, edgeAlpha));
        eGrad.addColorStop(1, rgba(pal.secondaryRgb, edgeAlpha));
        ctx.strokeStyle = eGrad;
        ctx.lineWidth = 0.95 + depthNorm * 0.8;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // Glowing crystal vertices
      for (const pt of projected) {
        const depthNorm = pt.z * 0.5 + 0.5;
        ctx.fillStyle = rgba(pal.primaryRgb, 0.25 + depthNorm * 0.6);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.4 + depthNorm * 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 5. Interactive Cursor Prism Spotlight
      const px = p.x * width;
      const py = p.y * height;
      const spot = ctx.createRadialGradient(px, py, 0, px, py, 240);
      spot.addColorStop(0, 'rgba(255,255,255,0.62)');
      spot.addColorStop(0.35, rgba(pal.primaryRgb, 0.14));
      spot.addColorStop(0.7, rgba(pal.secondaryRgb, 0.06));
      spot.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = spot;
      ctx.beginPath();
      ctx.arc(px, py, 240, 0, Math.PI * 2);
      ctx.fill();

      // 6. 3D Holographic Radar Scanner Wave on Network Probe / Switch
      if (radarRef.current) {
        const elapsed = Math.max(0, now - radarRef.current.start);
        const duration = 1200;
        if (elapsed < duration) {
          const prog = elapsed / duration;
          const eased = 1 - Math.pow(1 - prog, 3);
          const maxR = Math.hypot(width, height) * 0.92;
          const r = Math.max(0.5, eased * maxR);
          const fade = Math.max(0, 1 - prog);

          ctx.save();
          // Crisp electric-cyan radar ring
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = rgba(pal.primaryRgb, fade * 0.85);
          ctx.lineWidth = 2.5;
          ctx.stroke();

          // Trailing holographic energy band
          const band = ctx.createRadialGradient(cx, cy, Math.max(0, r - 110), cx, cy, r + 4);
          band.addColorStop(0, 'rgba(255,255,255,0)');
          band.addColorStop(0.7, rgba(pal.secondaryRgb, fade * 0.16));
          band.addColorStop(0.95, rgba(pal.primaryRgb, fade * 0.34));
          band.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = band;
          ctx.beginPath();
          ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          radarRef.current = null;
        }
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, [preset]);

  return <canvas ref={canvasRef} className="w-full h-full block" aria-hidden="true" />;
};
