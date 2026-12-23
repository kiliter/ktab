import React, { useEffect, useRef } from 'react';
import type { WallpaperPresetId } from '../types';

interface Props {
  preset: Exclude<WallpaperPresetId, 'custom'>;
  radarPulseKey: number;
}

interface CleanLightPalette {
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  primaryRgb: [number, number, number];
  secondaryRgb: [number, number, number];
  accentRgb: [number, number, number];
  gridAlpha: number;
  beamStyle: 'prism-ray' | 'sky-air' | 'titanium-hud' | 'arctic-ice' | 'glacier-v1';
}

const PALETTES: Record<Exclude<WallpaperPresetId, 'custom'>, CleanLightPalette> = {
  // 1. 纯白光学（零乳白！绝对干净的纯白画布 + 锐利三棱镜分光束 + 极细 3D 蓝青晶格）
  'pure-prism': {
    bgTop: '#FFFFFF',
    bgMid: '#FCFDFF',
    bgBottom: '#F5F9FF',
    primaryRgb: [0, 112, 243],
    secondaryRgb: [6, 182, 212],
    accentRgb: [236, 72, 153],
    gridAlpha: 0.14,
    beamStyle: 'prism-ray',
  },
  // 2. 晴空蔚蓝（清澈通透的高空晴朗天幕，空气感极强）
  'clear-sky': {
    bgTop: '#D6EEFF',
    bgMid: '#EEF8FF',
    bgBottom: '#FFFFFF',
    primaryRgb: [2, 132, 199],
    secondaryRgb: [56, 189, 248],
    accentRgb: [37, 99, 235],
    gridAlpha: 0.16,
    beamStyle: 'sky-air',
  },
  // 3. 航空钛银（博朗 / MacBook 阳极氧化银灰 + 工业橙与精密电蓝微光）
  'titanium-silver': {
    bgTop: '#E9EDF2',
    bgMid: '#F4F6F9',
    bgBottom: '#FFFFFF',
    primaryRgb: [37, 99, 235],
    secondaryRgb: [100, 116, 139],
    accentRgb: [255, 85, 0],
    gridAlpha: 0.18,
    beamStyle: 'titanium-hud',
  },
  // 4. 冰泉青玉（极净冷白 + 清透冰川翡翠光束）
  'arctic-jade': {
    bgTop: '#ECFEFB',
    bgMid: '#F8FFFE',
    bgBottom: '#F0F9FF',
    primaryRgb: [13, 148, 136],
    secondaryRgb: [6, 182, 212],
    accentRgb: [16, 185, 129],
    gridAlpha: 0.15,
    beamStyle: 'arctic-ice',
  },
  // 5. 量子冰川 (保留 v1 经典配色)
  'prism-glacier': {
    bgTop: '#ECF2FC',
    bgMid: '#F5F8FF',
    bgBottom: '#E6F0FF',
    primaryRgb: [14, 165, 233],
    secondaryRgb: [79, 70, 229],
    accentRgb: [236, 72, 153],
    gridAlpha: 0.21,
    beamStyle: 'glacier-v1',
  },
};

// Golden ratio icosahedron vertices for crisp 3D holographic crystal projection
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

    const pal = PALETTES[preset] ?? PALETTES['pure-prism'];
    let animId = 0;
    let width = 0;
    let height = 0;

    const packets = Array.from({ length: 12 }, (_, i) => ({
      lane: (i % 9) - 4,
      z: i / 12,
      speed: 0.13 + (i % 4) * 0.05,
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
      const parallaxX = (p.x - 0.5) * 40;
      const parallaxY = (p.y - 0.5) * 24;

      // 1. Razor-clean bright base
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, pal.bgTop);
      bg.addColorStop(0.55, pal.bgMid);
      bg.addColorStop(1, pal.bgBottom);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // 2. Style-specific crisp architectural optical lighting (NO muddy milky fog!)
      ctx.save();
      if (pal.beamStyle === 'prism-ray') {
        // Sharp diagonal optical prism dispersion shafts slicing across pure white
        ctx.translate(width * 0.52 - parallaxX * 0.6, height * 0.06 - parallaxY * 0.4);
        ctx.rotate(-0.42 + Math.sin(t * 0.35) * 0.03);
        const spectrum = [
          'rgba(14, 165, 233, 0.16)',
          'rgba(59, 130, 246, 0.13)',
          'rgba(139, 92, 246, 0.12)',
          'rgba(236, 72, 153, 0.10)',
          'rgba(20, 184, 166, 0.13)',
        ];
        spectrum.forEach((col, i) => {
          const offset = (i - 2) * 58;
          const beam = ctx.createLinearGradient(offset, -120, offset + 120, height * 1.15);
          beam.addColorStop(0, 'rgba(255,255,255,0)');
          beam.addColorStop(0.28, col);
          beam.addColorStop(0.68, col.replace(/[\d.]+\)$/, '0.04)'));
          beam.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = beam;
          ctx.fillRect(offset - 36, -120, 96, height * 1.3);
        });
      } else if (pal.beamStyle === 'sky-air') {
        // Crisp sunlit azure zenith shafts
        const sun = ctx.createRadialGradient(
          width * 0.5 - parallaxX * 0.4,
          -height * 0.12,
          0,
          width * 0.5,
          height * 0.05,
          width * 0.65
        );
        sun.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
        sun.addColorStop(0.35, 'rgba(56, 189, 248, 0.22)');
        sun.addColorStop(0.75, 'rgba(14, 165, 233, 0.06)');
        sun.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = sun;
        ctx.fillRect(0, 0, width, height);
      } else if (pal.beamStyle === 'titanium-hud') {
        // Brushed studio silver architectural edge light + sharp orange/blue laser accents
        const topRim = ctx.createLinearGradient(0, 0, width, 0);
        topRim.addColorStop(0, 'rgba(37, 99, 235, 0.08)');
        topRim.addColorStop(0.5, 'rgba(255, 255, 255, 0.65)');
        topRim.addColorStop(1, 'rgba(255, 85, 0, 0.08)');
        ctx.fillStyle = topRim;
        ctx.fillRect(0, 0, width, height * 0.45);
      } else if (pal.beamStyle === 'arctic-ice') {
        const ice = ctx.createRadialGradient(
          width * 0.78 + parallaxX * 0.4,
          height * 0.16,
          0,
          width * 0.78,
          height * 0.16,
          width * 0.48
        );
        ice.addColorStop(0, 'rgba(20, 184, 166, 0.22)');
        ice.addColorStop(0.55, 'rgba(6, 182, 212, 0.08)');
        ice.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = ice;
        ctx.fillRect(0, 0, width, height);
      } else {
        // v1 glacier
        const g1 = ctx.createRadialGradient(width * 0.2, height * 0.16, 0, width * 0.2, height * 0.16, width * 0.45);
        g1.addColorStop(0, rgba(pal.primaryRgb, 0.24));
        g1.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.restore();

      // 3. Crisp 3D Perspective Telemetry Floor Grid
      const horizonY = height * 0.45 - parallaxY * 0.32;
      const vanishX = width * 0.5 - parallaxX * 0.75;

      ctx.save();
      const laneCount = 15;
      for (let i = -laneCount; i <= laneCount; i++) {
        const bottomX = vanishX + i * (width * 0.115);
        const distFade = Math.max(0.03, 1 - Math.abs(i) / (laneCount + 1));
        const rayGrad = ctx.createLinearGradient(vanishX, horizonY, bottomX, height);
        rayGrad.addColorStop(0, rgba(pal.primaryRgb, 0));
        rayGrad.addColorStop(0.25, rgba(pal.primaryRgb, pal.gridAlpha * distFade));
        rayGrad.addColorStop(1, rgba(pal.secondaryRgb, pal.gridAlpha * 1.1 * distFade));
        ctx.strokeStyle = rayGrad;
        ctx.lineWidth = i === 0 ? 1.15 : 0.8;
        ctx.beginPath();
        ctx.moveTo(vanishX + i * 16, horizonY);
        ctx.lineTo(bottomX, height + 20);
        ctx.stroke();
      }

      const rows = 10;
      const scrollOffset = reducedMotion ? 0 : (t * 0.2) % 1;
      for (let r = 0; r < rows; r++) {
        const u = (r + scrollOffset) / rows;
        const depth = Math.pow(u, 2.25);
        const y = horizonY + depth * (height - horizonY + 30);
        const alpha = Math.sin(u * Math.PI) * pal.gridAlpha;
        ctx.strokeStyle = rgba(pal.primaryRgb, alpha);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Laser light packets racing along perspective lanes
      for (const pkt of packets) {
        const z = reducedMotion ? pkt.z : (pkt.z + t * pkt.speed) % 1;
        const d1 = Math.pow(z, 2.25);
        const d0 = Math.pow(Math.max(0, z - 0.085), 2.25);
        const y1 = horizonY + d1 * (height - horizonY + 20);
        const y0 = horizonY + d0 * (height - horizonY + 20);
        const x1 = vanishX + pkt.lane * (16 + d1 * (width * 0.115 - 16));
        const x0 = vanishX + pkt.lane * (16 + d0 * (width * 0.115 - 16));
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
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.fillStyle = rgba(rgb, 0.9 * fade);
        ctx.beginPath();
        ctx.arc(x1, y1, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 4. Real 3D Rotating Holographic Crystal Polyhedron + Gyroscope behind Clock
      const cx = width * 0.5 - parallaxX * 0.42;
      const cy = Math.min(182, height * 0.21) - parallaxY * 0.32;
      const scale = Math.min(width, height) * 0.15;

      ctx.save();
      const drawEllipticRing = (rx: number, ry: number, rot: number, dashed: boolean, col: string) => {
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

      drawEllipticRing(scale * 1.58, scale * 0.56, t * 0.12 - 0.18, true, rgba(pal.primaryRgb, 0.38));
      drawEllipticRing(scale * 1.94, scale * 0.72, -t * 0.08 + 0.15, false, rgba(pal.secondaryRgb, 0.24));

      const ax = t * 0.34 + (p.y - 0.5) * 1.05;
      const ay = t * 0.48 + (p.x - 0.5) * 1.35;
      const cosX = Math.cos(ax);
      const sinX = Math.sin(ax);
      const cosY = Math.cos(ay);
      const sinY = Math.sin(ay);

      const projected = VERTS.map(([vx, vy, vz]) => {
        const x1 = vx * cosY - vz * sinY;
        const z1 = vx * sinY + vz * cosY;
        const y2 = vy * cosX - z1 * sinX;
        const z2 = vy * sinX + z1 * cosX;
        const fov = 3.2 / (3.2 - z2);
        return { x: cx + x1 * scale * fov, y: cy + y2 * scale * fov, z: z2 };
      });

      for (const [i, j] of EDGES) {
        const a = projected[i];
        const b = projected[j];
        const depthNorm = (a.z + b.z) * 0.25 + 0.5;
        const edgeAlpha = 0.12 + depthNorm * 0.32;
        const eGrad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        eGrad.addColorStop(0, rgba(pal.primaryRgb, edgeAlpha));
        eGrad.addColorStop(1, rgba(pal.secondaryRgb, edgeAlpha));
        ctx.strokeStyle = eGrad;
        ctx.lineWidth = 0.9 + depthNorm * 0.75;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      for (const pt of projected) {
        const depthNorm = pt.z * 0.5 + 0.5;
        ctx.fillStyle = rgba(pal.primaryRgb, 0.25 + depthNorm * 0.6);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.3 + depthNorm * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 5. Crisp cursor optical halo
      const px = p.x * width;
      const py = p.y * height;
      const spot = ctx.createRadialGradient(px, py, 0, px, py, 210);
      spot.addColorStop(0, rgba(pal.primaryRgb, 0.11));
      spot.addColorStop(0.55, rgba(pal.secondaryRgb, 0.04));
      spot.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = spot;
      ctx.beginPath();
      ctx.arc(px, py, 210, 0, Math.PI * 2);
      ctx.fill();

      // 6. Sync Pulse Wave
      if (radarRef.current) {
        const elapsed = Math.max(0, now - radarRef.current.start);
        const duration = 1100;
        if (elapsed < duration) {
          const prog = elapsed / duration;
          const eased = 1 - Math.pow(1 - prog, 3);
          const maxR = Math.hypot(width, height) * 0.9;
          const r = Math.max(0.5, eased * maxR);
          const fade = Math.max(0, 1 - prog);

          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = rgba(pal.primaryRgb, fade * 0.78);
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.restore();
        } else {
          radarRef.current = null;
        }
      }

      animId = requestAnimationFrame(render);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (animId) {
          cancelAnimationFrame(animId);
          animId = 0;
        }
      } else if (!animId) {
        animId = requestAnimationFrame(render);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (!document.hidden) {
      animId = requestAnimationFrame(render);
    }
    return () => {
      if (animId) cancelAnimationFrame(animId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, [preset]);

  return <canvas ref={canvasRef} className="w-full h-full block" aria-hidden="true" />;
};
