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

function rgbStr(rgb: [number, number, number]): string {
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

function rgba(rgb: [number, number, number], a: number): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
}

function createSpotSprite(pal: CleanLightPalette): HTMLCanvasElement {
  const r = 210;
  const off = document.createElement('canvas');
  off.width = r * 2;
  off.height = r * 2;
  const octx = off.getContext('2d');
  if (octx) {
    const spot = octx.createRadialGradient(r, r, 0, r, r, r);
    spot.addColorStop(0, rgba(pal.primaryRgb, 0.11));
    spot.addColorStop(0.55, rgba(pal.secondaryRgb, 0.04));
    spot.addColorStop(1, 'rgba(255,255,255,0)');
    octx.fillStyle = spot;
    octx.beginPath();
    octx.arc(r, r, r, 0, Math.PI * 2);
    octx.fill();
  }
  return off;
}

export const LiquidPrismCanvas: React.FC<Props> = ({ preset, radarPulseKey }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef({ x: 0.5, y: 0.35, tx: 0.5, ty: 0.35 });
  const radarRef = useRef<{ start: number } | null>(null);
  const wakeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (radarPulseKey > 0) {
      radarRef.current = { start: performance.now() };
      wakeRef.current?.();
    }
  }, [radarPulseKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pal = PALETTES[preset] ?? PALETTES['pure-prism'];
    const primarySolid = rgbStr(pal.primaryRgb);
    const secondarySolid = rgbStr(pal.secondaryRgb);
    const accentSolid = rgbStr(pal.accentRgb);
    const edgeMidSolid = rgbStr([
      Math.round((pal.primaryRgb[0] + pal.secondaryRgb[0]) * 0.5),
      Math.round((pal.primaryRgb[1] + pal.secondaryRgb[1]) * 0.5),
      Math.round((pal.primaryRgb[2] + pal.secondaryRgb[2]) * 0.5),
    ]);
    const packetSolids = [primarySolid, secondarySolid, accentSolid];
    const spotSprite = createSpotSprite(pal);

    let animId = 0;
    let width = 0;
    let height = 0;
    let cachedBgGrad: CanvasGradient | null = null;
    let cachedTopRimGrad: CanvasGradient | null = null;

    const packets = Array.from({ length: 12 }, (_, i) => ({
      lane: (i % 9) - 4,
      z: i / 12,
      speed: 0.13 + (i % 4) * 0.05,
      colorType: i % 3,
    }));

    const projected = Array.from({ length: VERTS.length }, () => ({ x: 0, y: 0, z: 0 }));

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, pal.bgTop);
      bg.addColorStop(0.55, pal.bgMid);
      bg.addColorStop(1, pal.bgBottom);
      cachedBgGrad = bg;

      if (pal.beamStyle === 'titanium-hud') {
        const topRim = ctx.createLinearGradient(0, 0, width, 0);
        topRim.addColorStop(0, 'rgba(37, 99, 235, 0.08)');
        topRim.addColorStop(0.5, 'rgba(255, 255, 255, 0.65)');
        topRim.addColorStop(1, 'rgba(255, 85, 0, 0.08)');
        cachedTopRimGrad = topRim;
      } else {
        cachedTopRimGrad = null;
      }
    };
    resize();

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const scheduleFrame = () => {
      if (!animId && !document.hidden) {
        animId = requestAnimationFrame(render);
      }
    };
    wakeRef.current = scheduleFrame;

    const onResize = () => {
      resize();
      scheduleFrame();
    };
    window.addEventListener('resize', onResize, { passive: true });

    const onMouseMove = (e: MouseEvent) => {
      pointerRef.current.tx = e.clientX / Math.max(window.innerWidth, 1);
      pointerRef.current.ty = e.clientY / Math.max(window.innerHeight, 1);
      scheduleFrame();
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    const spectrumCols = [
      ['rgba(14, 165, 233, 0.16)', 'rgba(14, 165, 233, 0.04)'],
      ['rgba(59, 130, 246, 0.13)', 'rgba(59, 130, 246, 0.04)'],
      ['rgba(139, 92, 246, 0.12)', 'rgba(139, 92, 246, 0.04)'],
      ['rgba(236, 72, 153, 0.10)', 'rgba(236, 72, 153, 0.04)'],
      ['rgba(20, 184, 166, 0.13)', 'rgba(20, 184, 166, 0.04)'],
    ] as const;

    const render = (now: number) => {
      animId = 0;
      const t = reducedMotion ? 0 : now * 0.001;
      const p = pointerRef.current;
      p.x += (p.tx - p.x) * 0.065;
      p.y += (p.ty - p.y) * 0.065;
      const parallaxX = (p.x - 0.5) * 40;
      const parallaxY = (p.y - 0.5) * 24;

      // 1. Razor-clean bright base (cached gradient)
      ctx.globalAlpha = 1;
      ctx.fillStyle = cachedBgGrad ?? pal.bgTop;
      ctx.fillRect(0, 0, width, height);

      // 2. Style-specific crisp architectural optical lighting
      ctx.save();
      if (pal.beamStyle === 'prism-ray') {
        ctx.translate(width * 0.52 - parallaxX * 0.6, height * 0.06 - parallaxY * 0.4);
        ctx.rotate(-0.42 + Math.sin(t * 0.35) * 0.03);
        for (let i = 0; i < spectrumCols.length; i++) {
          const offset = (i - 2) * 58;
          const beam = ctx.createLinearGradient(offset, -120, offset + 120, height * 1.15);
          beam.addColorStop(0, 'rgba(255,255,255,0)');
          beam.addColorStop(0.28, spectrumCols[i][0]);
          beam.addColorStop(0.68, spectrumCols[i][1]);
          beam.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = beam;
          ctx.fillRect(offset - 36, -120, 96, height * 1.3);
        }
      } else if (pal.beamStyle === 'sky-air') {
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
        if (cachedTopRimGrad) {
          ctx.fillStyle = cachedTopRimGrad;
          ctx.fillRect(0, 0, width, height * 0.45);
        }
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
        const g1 = ctx.createRadialGradient(
          width * 0.2,
          height * 0.16,
          0,
          width * 0.2,
          height * 0.16,
          width * 0.45
        );
        g1.addColorStop(0, rgba(pal.primaryRgb, 0.24));
        g1.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.restore();

      // 3. Crisp 3D Perspective Telemetry Floor Grid (31 rays share 1 vertical gradient!)
      const horizonY = height * 0.45 - parallaxY * 0.32;
      const vanishX = width * 0.5 - parallaxX * 0.75;

      const sharedRayGrad = ctx.createLinearGradient(0, horizonY, 0, height);
      sharedRayGrad.addColorStop(0, rgba(pal.primaryRgb, 0));
      sharedRayGrad.addColorStop(0.25, rgba(pal.primaryRgb, pal.gridAlpha));
      sharedRayGrad.addColorStop(1, rgba(pal.secondaryRgb, pal.gridAlpha * 1.1));
      ctx.strokeStyle = sharedRayGrad;

      const laneCount = 15;
      for (let i = -laneCount; i <= laneCount; i++) {
        const bottomX = vanishX + i * (width * 0.115);
        const distFade = Math.max(0.03, 1 - Math.abs(i) / (laneCount + 1));
        ctx.globalAlpha = distFade;
        ctx.lineWidth = i === 0 ? 1.15 : 0.8;
        ctx.beginPath();
        ctx.moveTo(vanishX + i * 16, horizonY);
        ctx.lineTo(bottomX, height + 20);
        ctx.stroke();
      }

      const rows = 10;
      const scrollOffset = reducedMotion ? 0 : (t * 0.2) % 1;
      ctx.strokeStyle = primarySolid;
      ctx.lineWidth = 0.8;
      for (let r = 0; r < rows; r++) {
        const u = (r + scrollOffset) / rows;
        const depth = Math.pow(u, 2.25);
        const y = horizonY + depth * (height - horizonY + 30);
        ctx.globalAlpha = Math.sin(u * Math.PI) * pal.gridAlpha;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Laser light packets racing along perspective lanes
      for (let i = 0; i < packets.length; i++) {
        const pkt = packets[i];
        const z = reducedMotion ? pkt.z : (pkt.z + t * pkt.speed) % 1;
        const d1 = Math.pow(z, 2.25);
        const d0 = Math.pow(Math.max(0, z - 0.085), 2.25);
        const y1 = horizonY + d1 * (height - horizonY + 20);
        const y0 = horizonY + d0 * (height - horizonY + 20);
        const x1 = vanishX + pkt.lane * (16 + d1 * (width * 0.115 - 16));
        const x0 = vanishX + pkt.lane * (16 + d0 * (width * 0.115 - 16));
        const colSolid = packetSolids[pkt.colorType];
        const fade = Math.sin(z * Math.PI);

        ctx.strokeStyle = colSolid;
        ctx.globalAlpha = 0.48 * fade;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.fillStyle = colSolid;
        ctx.globalAlpha = 0.9 * fade;
        ctx.beginPath();
        ctx.arc(x1, y1, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Real 3D Rotating Holographic Crystal Polyhedron + Gyroscope behind Clock
      const cx = width * 0.5 - parallaxX * 0.42;
      const cy = Math.min(182, height * 0.21) - parallaxY * 0.32;
      const scale = Math.min(width, height) * 0.15;

      const drawEllipticRing = (
        rx: number,
        ry: number,
        rot: number,
        dashed: boolean,
        col: string,
        alpha: number
      ) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.strokeStyle = col;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 1;
        if (dashed) ctx.setLineDash([4, 7]);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };

      drawEllipticRing(scale * 1.58, scale * 0.56, t * 0.12 - 0.18, true, primarySolid, 0.38);
      drawEllipticRing(scale * 1.94, scale * 0.72, -t * 0.08 + 0.15, false, secondarySolid, 0.24);

      const ax = t * 0.34 + (p.y - 0.5) * 1.05;
      const ay = t * 0.48 + (p.x - 0.5) * 1.35;
      const cosX = Math.cos(ax);
      const sinX = Math.sin(ax);
      const cosY = Math.cos(ay);
      const sinY = Math.sin(ay);

      for (let i = 0; i < VERTS.length; i++) {
        const [vx, vy, vz] = VERTS[i];
        const x1 = vx * cosY - vz * sinY;
        const z1 = vx * sinY + vz * cosY;
        const y2 = vy * cosX - z1 * sinX;
        const z2 = vy * sinX + z1 * cosX;
        const fov = 3.2 / (3.2 - z2);
        const slot = projected[i];
        slot.x = cx + x1 * scale * fov;
        slot.y = cy + y2 * scale * fov;
        slot.z = z2;
      }

      ctx.strokeStyle = edgeMidSolid;
      for (let k = 0; k < EDGES.length; k++) {
        const [i, j] = EDGES[k];
        const a = projected[i];
        const b = projected[j];
        const depthNorm = (a.z + b.z) * 0.25 + 0.5;
        ctx.globalAlpha = 0.12 + depthNorm * 0.32;
        ctx.lineWidth = 0.9 + depthNorm * 0.75;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      ctx.fillStyle = primarySolid;
      for (let i = 0; i < projected.length; i++) {
        const pt = projected[i];
        const depthNorm = pt.z * 0.5 + 0.5;
        ctx.globalAlpha = 0.25 + depthNorm * 0.6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.3 + depthNorm * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Crisp cursor optical halo (pre-baked sprite, 0 createRadialGradient per frame)
      ctx.globalAlpha = 1;
      ctx.drawImage(spotSprite, p.x * width - 210, p.y * height - 210, 420, 420);

      // 6. Sync Pulse Wave
      if (radarRef.current) {
        const elapsed = Math.max(0, now - radarRef.current.start);
        const duration = 1100;
        if (elapsed < duration) {
          const prog = elapsed / duration;
          const invP = 1 - prog;
          const eased = 1 - invP * invP * invP;
          const maxR = Math.hypot(width, height) * 0.9;
          const r = Math.max(0.5, eased * maxR);
          const fade = Math.max(0, invP);

          ctx.strokeStyle = primarySolid;
          ctx.globalAlpha = fade * 0.78;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          radarRef.current = null;
        }
      }

      ctx.globalAlpha = 1;
      const pointerSettled =
        Math.abs(p.tx - p.x) < 0.0006 && Math.abs(p.ty - p.y) < 0.0006;
      if (!reducedMotion || !pointerSettled || radarRef.current !== null) {
        animId = requestAnimationFrame(render);
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (animId) {
          cancelAnimationFrame(animId);
          animId = 0;
        }
      } else {
        scheduleFrame();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    scheduleFrame();

    return () => {
      wakeRef.current = null;
      if (animId) cancelAnimationFrame(animId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, [preset]);

  return <canvas ref={canvasRef} className="w-full h-full block" aria-hidden="true" />;
};
