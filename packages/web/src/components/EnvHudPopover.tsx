import React, { useCallback, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Check, Copy } from 'lucide-react';
import { formatShortHost } from '@ktab/shared';
import { ENV_TONE_STYLES } from '../data/seedData';
import type { ProjectEnvItem } from '../types';

/**
 * 《空洞骑士：丝之歌》顶部大黄蜂面具巴洛克卷草冠（viewBox="0 0 244 28", cx = 122, 面板顶边咬合线 y ≈ 19.4）
 * - 正中独立雕刻大黄蜂（Hornet）标志性修长内收双角面具 + 斜置杏仁形 evenodd 镂空眼孔
 * - 左侧闭合变粗细三次贝塞尔卷草藤（内侧饱满内卷 C 形大涡卷 + 底部反旋小卷芽 + 起伏 S 主花茎与后掠刺叶/下卷钩 + 末端三叶巴洛克旋卷花束）
 * - 右侧通过 <g transform="translate(244, 0) scale(-1, 1)"> 实现 100% 数学级镜像对称
 */
const CROWN_HORNET_MASK_PATH = [
  'M 122 19.6',
  'C 118.8 19.4, 116.0 16.2, 115.6 11.8',
  'C 115.2 7.4, 116.3 3.2, 118.2 0.6',
  'C 118.7 4.4, 119.7 10.8, 122 10.8',
  'C 124.3 10.8, 125.3 4.4, 125.8 0.6',
  'C 127.7 3.2, 128.8 7.4, 128.4 11.8',
  'C 128.0 16.2, 125.2 19.4, 122 19.6 Z',
  'M 117.0 12.9 C 119.1 13.1, 120.7 15.0, 120.8 17.4 C 118.5 17.2, 117.1 15.3, 117.0 12.9 Z',
  'M 127.0 12.9 C 124.9 13.1, 123.3 15.0, 123.2 17.4 C 125.5 17.2, 126.9 15.3, 127.0 12.9 Z',
].join(' ');

const CROWN_LEFT_BAROQUE_VINE_PATH = [
  // 紧贴大黄蜂面具左颊的饱满向内旋卷 C 形大涡卷 + 圆珠底脚
  'M 113.2 18.2',
  'C 113.8 19.0, 112.8 19.7, 111.2 19.6',
  'C 107.6 19.4, 103.6 16.8, 103.0 12.6',
  'C 102.4 8.6, 105.2 6.3, 108.8 6.7',
  'C 112.2 7.1, 114.0 9.8, 112.8 12.4',
  'C 111.8 14.4, 109.2 14.8, 108.0 13.2',
  'C 107.1 12.0, 107.8 10.3, 109.3 10.2',
  'C 110.4 10.1, 111.0 11.0, 110.5 11.9',
  'C 111.0 10.4, 110.1 8.9, 108.4 8.9',
  'C 106.3 8.9, 105.2 10.9, 105.8 13.2',
  'C 106.4 15.4, 108.6 17.0, 111.4 17.4',
  'C 112.4 17.5, 112.9 17.7, 113.2 18.2 Z',
  // 外侧反旋小卷芽 + 微起伏 S 形变粗细主花茎 + 后掠刺叶芽 + 末端三叶巴洛克旋卷花束
  'M 104.2 15.8',
  'C 103.0 13.8, 101.0 12.5, 98.8 12.7',
  'C 96.6 12.9, 95.5 14.7, 96.5 16.4',
  'C 97.3 17.6, 99.1 17.6, 99.6 16.3',
  'C 99.9 15.4, 99.1 14.7, 98.3 15.0',
  'C 98.6 14.2, 99.7 14.2, 100.3 14.9',
  'C 101.0 15.9, 100.2 17.5, 98.0 17.9',
  'C 93.8 18.5, 88.2 18.0, 82.5 16.6',
  'C 78.2 15.5, 74.8 13.9, 72.2 12.5',
  'C 73.6 11.7, 74.9 11.0, 76.2 10.4',
  'C 73.8 10.3, 70.8 11.1, 68.0 12.3',
  'C 60.8 10.9, 50.8 11.0, 41.6 11.5',
  'C 37.6 11.7, 34.2 10.9, 31.2 9.6',
  'C 33.2 12.0, 36.6 13.3, 40.8 13.8',
  'C 35.4 14.4, 30.0 15.3, 25.2 15.8',
  // 三叶巴洛克花束①：上方顺时针内卷圆钩
  'C 24.4 15.2, 21.8 14.0, 21.2 12.2',
  'C 20.6 10.4, 21.8 9.2, 23.4 9.5',
  'C 24.6 9.7, 25.0 11.0, 24.0 11.7',
  'C 23.3 12.2, 22.4 11.8, 22.4 11.0',
  'C 22.2 12.3, 23.5 13.2, 24.9 12.6',
  'C 26.6 11.9, 27.0 9.6, 25.4 8.3',
  'C 23.6 6.9, 19.8 7.5, 18.2 10.0',
  'C 17.2 11.6, 17.0 13.2, 17.6 14.5',
  // 三叶巴洛克花束②：向外舒展上挑主尖叶
  'C 13.6 16.0, 8.4 16.2, 3.8 14.2',
  'C 6.2 17.8, 11.2 19.1, 16.2 18.7',
  // 三叶巴洛克花束③：下方垂过顶边线轻搭圆角肩部的饱满水滴卷芽
  'C 15.2 21.6, 17.0 24.7, 20.6 24.9',
  'C 23.8 25.1, 25.8 22.8, 24.7 20.6',
  'C 23.8 19.0, 21.6 19.0, 21.0 20.5',
  'C 20.6 21.4, 21.4 22.3, 22.4 22.1',
  'C 21.4 22.9, 19.8 22.4, 19.4 21.1',
  'C 18.9 19.4, 20.4 17.9, 23.6 17.8',
  'C 27.8 17.7, 31.4 19.4, 34.8 19.4',
  'C 37.6 19.4, 39.0 18.1, 37.6 17.1',
  'C 43.4 15.6, 50.4 14.3, 57.4 14.7',
  // 中段拱腹下方内卷小逗号叶钩
  'C 56.0 16.7, 57.2 19.3, 60.2 19.4',
  'C 62.8 19.5, 64.2 17.7, 63.0 16.3',
  'C 62.0 15.3, 60.4 15.7, 60.4 16.9',
  'C 59.8 16.1, 60.4 14.9, 62.0 14.7',
  'C 65.0 14.4, 68.8 15.5, 73.6 17.3',
  'C 79.2 19.3, 85.8 19.7, 93.4 19.4',
  'C 98.6 19.2, 102.2 18.0, 104.2 15.8 Z',
].join(' ');

/**
 * 《空洞骑士：丝之歌》底部圣甲虫圆印与直立 S 涡卷羽叶托（viewBox="0 0 228 22", cx = 114, 面板底边咬合线 y ≈ 6.6）
 * - 正中独立雕刻纵向中缝对半圣甲虫/织铃圆印（左右半月甲壳 + 每半壳 2 道 evenodd 微刻横纹）
 * - 左侧正立 S 形上下双旋涡卷 + 弓形花茎（上棘尖 + 下垂小卷钩芽）+ 向上翘起 3 齿宽幅锯齿莨菪羽叶翼
 * - 右侧通过 <g transform="translate(228, 0) scale(-1, 1)"> 镜像形成 Ƨ 涡卷与对称托角羽翼
 */
const PEDESTAL_SCARAB_SEAL_PATH = [
  // 左半月圣甲虫甲壳 + 2 道微刻横纹
  'M 112.55 7.1',
  'C 113.05 7.1, 113.3 7.38, 113.3 7.85',
  'L 113.3 18.35',
  'C 113.3 18.82, 113.05 19.1, 112.55 19.1',
  'C 109.65 18.8, 107.9 16.25, 107.9 13.1',
  'C 107.9 9.95, 109.65 7.4, 112.55 7.1 Z',
  'M 109.55 11.1 C 110.35 10.52, 111.55 10.52, 112.25 11.1 C 111.55 11.68, 110.35 11.68, 109.55 11.1 Z',
  'M 109.55 15.1 C 110.35 14.52, 111.55 14.52, 112.25 15.1 C 111.55 15.68, 110.35 15.68, 109.55 15.1 Z',
  // 右半月圣甲虫甲壳 + 2 道微刻横纹（相对 cx = 114 绝对对称）
  'M 115.45 7.1',
  'C 114.95 7.1, 114.7 7.38, 114.7 7.85',
  'L 114.7 18.35',
  'C 114.7 18.82, 114.95 19.1, 115.45 19.1',
  'C 118.35 18.8, 120.1 16.25, 120.1 13.1',
  'C 120.1 9.95, 118.35 7.4, 115.45 7.1 Z',
  'M 118.45 11.1 C 117.65 10.52, 116.45 10.52, 115.75 11.1 C 116.45 11.68, 117.65 11.68, 118.45 11.1 Z',
  'M 118.45 15.1 C 117.65 14.52, 116.45 14.52, 115.75 15.1 C 116.45 15.68, 117.65 15.68, 118.45 15.1 Z',
].join(' ');

const PEDESTAL_LEFT_ACANTHUS_WING_PATH = [
  // 正立 S 形上下双旋涡卷
  'M 104.0 10.4',
  'C 103.0 10.1, 102.6 9.0, 103.4 8.4',
  'C 102.4 8.2, 101.4 8.9, 101.5 10.0',
  'C 101.6 11.3, 103.5 12.3, 104.9 13.8',
  'C 106.5 15.5, 106.5 18.1, 104.5 19.4',
  'C 102.7 20.5, 99.8 20.2, 98.6 18.5',
  'C 97.6 17.0, 98.4 15.2, 100.0 15.1',
  'C 101.2 15.0, 101.9 15.9, 101.5 16.9',
  'C 101.1 17.6, 100.2 17.6, 99.9 17.0',
  'C 100.2 18.0, 101.6 18.2, 102.6 17.5',
  'C 103.7 16.7, 103.6 15.3, 102.1 13.8',
  // 从 S 腰部弓起弧形花茎 + 中段下垂小卷钩芽
  'C 100.1 12.6, 95.8 10.9, 89.6 10.2',
  'C 83.8 9.5, 78.2 10.4, 73.6 12.7',
  'C 71.8 13.6, 70.6 15.2, 70.6 17.2',
  'C 70.6 19.7, 68.4 21.5, 65.6 21.3',
  'C 63.0 21.1, 61.6 19.0, 62.8 17.2',
  'C 63.6 15.9, 65.4 15.9, 66.0 17.1',
  'C 66.4 17.9, 65.8 18.7, 64.9 18.6',
  'C 65.8 19.2, 67.2 18.8, 67.6 17.6',
  'C 68.0 16.2, 67.0 14.8, 64.8 14.6',
  // 向上优雅翘起的 3 齿宽幅锯齿莨菪羽叶翼（Acanthus feather leaf）
  'C 61.6 14.4, 59.0 15.8, 56.2 17.4',
  'C 52.0 19.4, 47.2 20.4, 42.6 20.1',
  'C 43.8 19.2, 44.6 18.5, 45.2 17.9',
  'C 39.2 19.7, 32.2 20.1, 25.8 19.2',
  'C 27.2 18.3, 28.3 17.6, 29.1 16.9',
  'C 23.2 17.1, 17.8 16.2, 13.2 14.4',
  'C 14.6 13.8, 15.7 13.2, 16.5 12.6',
  'C 11.0 11.0, 6.8 8.6, 4.4 5.5',
  'C 14.4 11.4, 30.8 14.2, 48.2 13.8',
  'C 47.2 13.0, 46.4 12.3, 45.6 11.8',
  'C 49.8 11.7, 54.4 12.4, 58.6 13.0',
  // 上沿小棘尖与回接正立 S 顶旋钩
  'C 63.6 12.2, 68.4 10.0, 73.6 8.3',
  'C 72.8 7.4, 72.3 6.5, 72.0 5.8',
  'C 75.2 6.6, 78.4 7.6, 81.8 7.7',
  'C 87.8 7.1, 94.0 7.6, 99.0 9.6',
  'C 98.8 7.8, 100.4 6.6, 102.6 6.7',
  'C 105.0 6.8, 106.5 8.3, 105.8 9.9',
  'C 105.4 10.6, 104.6 10.7, 104.0 10.4 Z',
].join(' ');

interface SilksongOrnamentProps {
  uid: string;
  isDarkWp: boolean;
}

const EnvSilksongCrownSvg: React.FC<SilksongOrnamentProps> = React.memo(({ uid, isDarkWp }) => {
  // 暗态月光暖象牙立体渐变；亮态深锻古铜香槟金立体渐变（去除厚重白色贴纸 stroke，采用纯几何矢量抗锯齿填充）
  const hi = isDarkWp ? '#FFFDF5' : '#63461A';
  const mid = isDarkWp ? '#EAD3A2' : '#85622C';
  const lo = isDarkWp ? '#C8A86C' : '#A47E43';
  const bevel = isDarkWp ? 'rgba(10, 8, 6, 0.72)' : 'rgba(255, 253, 248, 0.78)';
  const maskGradId = `${uid}-crown-mask`;
  const vineGradId = `${uid}-crown-vine`;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 244 28"
      shapeRendering="geometricPrecision"
      className="env-silksong-crown pointer-events-none absolute left-1/2 -top-[18px] -translate-x-1/2 w-[236px] h-[26px] z-30 overflow-visible"
    >
      <defs>
        <linearGradient
          id={maskGradId}
          gradientUnits="userSpaceOnUse"
          x1="122"
          y1="0.6"
          x2="122"
          y2="19.6"
        >
          <stop offset="0%" stopColor={hi} />
          <stop offset="56%" stopColor={mid} />
          <stop offset="100%" stopColor={lo} />
        </linearGradient>
        <linearGradient
          id={vineGradId}
          gradientUnits="userSpaceOnUse"
          x1="116"
          y1="7"
          x2="4"
          y2="20"
        >
          <stop offset="0%" stopColor={hi} />
          <stop offset="52%" stopColor={mid} />
          <stop offset="100%" stopColor={lo} />
        </linearGradient>
      </defs>

      {/* 0.45px 纯矢量无描边微浮雕高光垫层（零粗 stroke 贴纸毛刺锯齿） */}
      <g transform="translate(0, 0.45)" fill={bevel}>
        <path fillRule="evenodd" d={CROWN_HORNET_MASK_PATH} />
        <path fillRule="evenodd" d={CROWN_LEFT_BAROQUE_VINE_PATH} />
        <g transform="translate(244, 0) scale(-1, 1)">
          <path fillRule="evenodd" d={CROWN_LEFT_BAROQUE_VINE_PATH} />
        </g>
      </g>

      {/* 三色阶深锻古铜香槟金（亮态）/ 月光暖象牙（暗态）纯矢量平滑抗锯齿主层 */}
      <path fill={`url(#${maskGradId})`} fillRule="evenodd" d={CROWN_HORNET_MASK_PATH} />
      <path fill={`url(#${vineGradId})`} fillRule="evenodd" d={CROWN_LEFT_BAROQUE_VINE_PATH} />
      <g transform="translate(244, 0) scale(-1, 1)">
        <path fill={`url(#${vineGradId})`} fillRule="evenodd" d={CROWN_LEFT_BAROQUE_VINE_PATH} />
      </g>
    </svg>
  );
});

EnvSilksongCrownSvg.displayName = 'EnvSilksongCrownSvg';

const EnvSilksongPedestalSvg: React.FC<SilksongOrnamentProps> = React.memo(({ uid, isDarkWp }) => {
  const hi = isDarkWp ? '#FFFDF5' : '#63461A';
  const mid = isDarkWp ? '#EAD3A2' : '#85622C';
  const lo = isDarkWp ? '#C8A86C' : '#A47E43';
  const bevel = isDarkWp ? 'rgba(10, 8, 6, 0.72)' : 'rgba(255, 253, 248, 0.78)';
  const sealGradId = `${uid}-ped-seal`;
  const wingGradId = `${uid}-ped-wing`;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 228 22"
      shapeRendering="geometricPrecision"
      className="env-silksong-pedestal pointer-events-none absolute left-1/2 -bottom-[14px] -translate-x-1/2 w-[220px] h-[20px] z-30 overflow-visible"
    >
      <defs>
        <linearGradient
          id={sealGradId}
          gradientUnits="userSpaceOnUse"
          x1="114"
          y1="7"
          x2="114"
          y2="19.2"
        >
          <stop offset="0%" stopColor={hi} />
          <stop offset="54%" stopColor={mid} />
          <stop offset="100%" stopColor={lo} />
        </linearGradient>
        <linearGradient
          id={wingGradId}
          gradientUnits="userSpaceOnUse"
          x1="108"
          y1="7.5"
          x2="4"
          y2="18.5"
        >
          <stop offset="0%" stopColor={hi} />
          <stop offset="52%" stopColor={mid} />
          <stop offset="100%" stopColor={lo} />
        </linearGradient>
      </defs>

      {/* 0.45px 纯矢量无描边微浮雕高光垫层（零粗 stroke 贴纸毛刺锯齿） */}
      <g transform="translate(0, 0.45)" fill={bevel}>
        <path fillRule="evenodd" d={PEDESTAL_SCARAB_SEAL_PATH} />
        <path fillRule="evenodd" d={PEDESTAL_LEFT_ACANTHUS_WING_PATH} />
        <g transform="translate(228, 0) scale(-1, 1)">
          <path fillRule="evenodd" d={PEDESTAL_LEFT_ACANTHUS_WING_PATH} />
        </g>
      </g>

      {/* 三色阶 18K 香槟金 / 月光暖象牙立体主浮雕层 */}
      <path fill={`url(#${sealGradId})`} fillRule="evenodd" d={PEDESTAL_SCARAB_SEAL_PATH} />
      <path fill={`url(#${wingGradId})`} fillRule="evenodd" d={PEDESTAL_LEFT_ACANTHUS_WING_PATH} />
      <g transform="translate(228, 0) scale(-1, 1)">
        <path
          fill={`url(#${wingGradId})`}
          fillRule="evenodd"
          d={PEDESTAL_LEFT_ACANTHUS_WING_PATH}
        />
      </g>
    </svg>
  );
});

EnvSilksongPedestalSvg.displayName = 'EnvSilksongPedestalSvg';

export interface PopoverCoords {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
  tetherOffsetX: number;
  tetherLength?: number;
  placement: 'bottom' | 'top';
  maxListHeight: number;
}

interface Props {
  title: string;
  envs: ProjectEnvItem[];
  coords: PopoverCoords;
  isDarkWp: boolean;
  vividHover?: boolean;
  launchedEnvId: string | null;
  copiedKey: string | null;
  onKeepOpen: () => void;
  onScheduleClose: () => void;
  onLaunchEnv: (env: ProjectEnvItem) => void;
  onCopyUrl: (e: React.MouseEvent, url: string, key: string) => void;
}

/**
 * 120FPS Portaled 18K Gold-Foil Multi-Env Launcher:
 * - Outer fixed container stays 100% stationary (zero border jitter, safe bottom upward-flip)
 * - Inner `.env-hud-surface` tracks pointer via rAF for subtle 3D tilt (±4.5deg) & 24K foil sheen (0 setState)
 * - Pure CSS Tailwind `group/row` obsidian-gold hover (0 React hover state, 0 SVG remounts)
 */
export const EnvHudPopover: React.FC<Props> = React.memo(
  ({
    title,
    envs,
    coords,
    isDarkWp,
    vividHover = true,
    launchedEnvId,
    copiedKey,
    onKeepOpen,
    onScheduleClose,
    onLaunchEnv,
    onCopyUrl,
  }) => {
    const rawUid = useId();
    const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
    const dockRef = useRef<HTMLDivElement>(null);
    const surfaceRef = useRef<HTMLDivElement>(null);
    const rectRef = useRef<DOMRect | null>(null);
    const rafIdRef = useRef<number | null>(null);
    const pointerPosRef = useRef<{ clientX: number; clientY: number }>({
      clientX: 0,
      clientY: 0,
    });

    const cancelPendingRaf = useCallback(() => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    }, []);

    useEffect(() => {
      return () => {
        cancelPendingRaf();
      };
    }, [cancelPendingRaf]);

    const handleDockMouseEnter = () => {
      onKeepOpen();
      rectRef.current = dockRef.current?.getBoundingClientRect() ?? null;
    };

    const handleDockMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (!rectRef.current) {
        rectRef.current = dockRef.current?.getBoundingClientRect() ?? null;
      }
      pointerPosRef.current.clientX = e.clientX;
      pointerPosRef.current.clientY = e.clientY;

      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const el = surfaceRef.current;
        const rect = rectRef.current;
        if (!el || !rect) return;

        if (el.dataset.tracking !== 'true') {
          el.dataset.tracking = 'true';
        }

        const x = Math.max(0, Math.min(rect.width, pointerPosRef.current.clientX - rect.left));
        const y = Math.max(0, Math.min(rect.height, pointerPosRef.current.clientY - rect.top));
        el.style.setProperty('--mx', `${x}px`);
        el.style.setProperty('--my', `${y}px`);

        const px = rect.width > 0 ? x / rect.width : 0.5;
        const py = rect.height > 0 ? y / rect.height : 0.5;
        const tiltMax = vividHover ? 8.5 : 5;
        const liftY = vividHover ? -5 : -2.5;
        const scaleVal = vividHover ? 1.024 : 1.012;
        const rotY = (px - 0.5) * tiltMax * 2;
        const rotX = (0.5 - py) * tiltMax * 2;
        el.style.transform = `perspective(720px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(${liftY}px) scale(${scaleVal})`;
      });
    };

    const handleDockMouseLeave = () => {
      cancelPendingRaf();
      rectRef.current = null;
      if (surfaceRef.current) {
        delete surfaceRef.current.dataset.tracking;
        surfaceRef.current.style.transform = '';
      }
      onScheduleClose();
    };

    const tetherLen = Math.max(24, coords.tetherLength ?? 34);
    const centerDx = Math.abs(coords.tetherOffsetX - coords.width / 2);
    const overOrnament =
      coords.placement === 'top' ? centerDx <= 112 : centerDx <= 120;
    // 连接丝线严格悬停在大黄蜂双角尖（-18px）上方或圣甲虫圆印（-14px）下方外侧，绝不穿入面具额头
    const ornamentDockInset = overOrnament
      ? coords.placement === 'top'
        ? 15
        : 20
      : 2;
    const tetherBeamHeight = Math.max(7, tetherLen - ornamentDockInset);

    return createPortal(
      <div
        ref={dockRef}
        onMouseEnter={handleDockMouseEnter}
        onMouseMove={handleDockMouseMove}
        onMouseLeave={handleDockMouseLeave}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        style={
          {
            left: coords.left,
            top: coords.top,
            bottom: coords.bottom,
            width: coords.width,
            '--dock-origin-y': coords.placement === 'top' ? '8px' : '-8px',
          } as React.CSSProperties
        }
        data-dark-wp={isDarkWp ? 'true' : 'false'}
        className="env-hud-dock fixed z-[105] select-none"
      >
        {/* Dynamic invisible hover bridge spanning the exact tether gap between Card/Dock & HUD */}
        <div
          style={
            coords.placement === 'top'
              ? { height: tetherLen + 16, bottom: -(tetherLen + 8) }
              : { height: tetherLen + 16, top: -(tetherLen + 8) }
          }
          className="absolute left-0 right-0"
        />

        {/* 4 flat sibling progressive bokeh stages (NEVER nested inside a masked parent, which would create a Blink Backdrop Root and kill child blur!):
            Steps blur radius smoothly 4px -> 10px -> 18px -> 28px across Hornet's Crown & Scarab Pedestal with zero detectable edge */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[5]">
          <span className="env-hud-blur-s1" />
          <span className="env-hud-blur-s2" />
          <span className="env-hud-blur-s3" />
          <span className="env-hud-blur-s4" />
        </div>

        {/* Gossamer 18K Champagne-Gold Silk Tether (z-10 behind z-30 surface & stopping strictly outside Hornet horns / Scarab seal) */}
        <div
          aria-hidden="true"
          style={{
            left: coords.tetherOffsetX,
            height: tetherBeamHeight,
            ...(coords.placement === 'top'
              ? { bottom: -(tetherLen - 2) }
              : { top: -(tetherLen - 2) }),
            transformOrigin: coords.placement === 'top' ? 'bottom' : 'top',
          }}
          className={`env-tether-beam pointer-events-none absolute z-10 -translate-x-1/2 flex items-center justify-between ${
            coords.placement === 'top' ? 'flex-col-reverse' : 'flex-col'
          }`}
        >
          {/* Delicate Micro-Anchor Pip below Card label / above Dock Tile */}
          <span className="w-1 h-1 rounded-full bg-[#D8B65C] ring-1 ring-[#EAD190]/45 shrink-0" />
          {/* 1px Silk-Gold Hairline Shaft tapering cleanly toward the Silksong Crown / Pedestal */}
          <span
            className={`relative w-[1px] flex-1 overflow-hidden ${
              coords.placement === 'top'
                ? 'bg-gradient-to-t from-[#C6A25B] via-[#E8CD89]/85 to-transparent'
                : 'bg-gradient-to-b from-[#C6A25B] via-[#E8CD89]/85 to-transparent'
            }`}
          >
            <span
              className={
                coords.placement === 'top'
                  ? 'env-tether-pulse-up'
                  : 'env-tether-pulse-down'
              }
            />
          </span>
          {!overOrnament && (
            <span className="w-1 h-1 rotate-45 bg-[#DFC27D] border border-[#B38E46] shrink-0" />
          )}
        </div>

        {/* Inner Tiltable Snow-Ivory Stationery & 4-Edge Flowing Hot-Stamped Gold Surface (z-30 strictly above tether; wrapped in .env-hud-enter so outer .env-hud-dock stays opacity:1 from t=0ms and never delays backdrop-filter!) */}
        <div className="env-hud-enter relative z-30">
          <div
            ref={surfaceRef}
            className="env-hud-surface relative rounded-2xl p-2.5"
          >
          {/* Silksong Hornet Baroque Crown & Scarab Acanthus Pedestal (outside .env-hud-clip so unclipped & 1:1 3D tilt-synced) */}
          <EnvSilksongCrownSvg uid={uid} isDarkWp={isDarkWp} />
          <EnvSilksongPedestalSvg uid={uid} isDarkWp={isDarkWp} />

          {/* Inner rounded clip layer for lattice & foil sweep so outer ::after flowing gold rim stays 100% unclipped */}
          <div aria-hidden="true" className="env-hud-clip">
            <div className="hud-corners" />
            <div className="tile-hover-sheen" />
          </div>

          {/* Compact Antique Champagne-Bronze Telemetry Header */}
          <div className="relative z-10 px-2 pb-1.5 mb-2">
            <div className="flex items-center justify-between gap-2 pb-1.5">
              <span
                className={`font-mono-tech text-[10px] font-semibold tracking-wider uppercase truncate ${
                  isDarkWp ? 'text-[#DFCFAF]' : 'text-[#8C7247]'
                }`}
              >
                {title} · {envs.length} ENV
              </span>
              <span
                className={`font-mono-tech text-[9.5px] font-medium shrink-0 ${
                  isDarkWp ? 'text-[#CBB07E]' : 'text-[#9E8250]'
                }`}
              >
                按 1-{envs.length} 直达
              </span>
            </div>
            <div className="gold-hairline-divider" />
          </div>

          {/* 120FPS Pure-CSS Tailwind group/row Stationery Gold List */}
          <div
            style={{ maxHeight: coords.maxListHeight }}
            className="relative z-10 space-y-1.5 overflow-y-auto ktab-scroll pr-0.5"
          >
            {envs.map((env, idx) => {
              const tone = ENV_TONE_STYLES[env.tone];
              const justLaunched = launchedEnvId === env.id;

              return (
                <div
                  key={env.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onLaunchEnv(env);
                  }}
                  className={`group/row relative flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border cursor-pointer transition-[transform,background-color,color,border-color] duration-100 ${
                    justLaunched
                      ? '!bg-emerald-600 !border-emerald-500 !text-white'
                      : isDarkWp
                      ? 'bg-[#1F1D1A]/75 border-[#C6AC7A]/26 text-[#FAF7F0] hover:bg-[#2A2620]/95 hover:border-[#D4BA88]/75 hover:text-white hover:translate-x-[2px]'
                      : 'bg-white/74 border-[#E0D4BD]/85 text-[#221F1C] hover:bg-[#FAF5E8]/95 hover:border-[#BD9E63] hover:text-[#1A1714] hover:translate-x-[2px]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute left-0 top-2 bottom-2 w-[2px] rounded-r-full transition-opacity duration-100 ${
                      justLaunched ? 'opacity-0' : 'opacity-0 group-hover/row:opacity-100'
                    }`}
                    style={{
                      backgroundColor: '#B89A62',
                    }}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: justLaunched ? '#FFFFFF' : tone.dot,
                        }}
                      />
                      <span className="font-display font-bold text-[12px] leading-tight truncate">
                        {env.label}
                      </span>
                      {env.note && (
                        <span
                          className={`text-[9px] font-medium px-2 py-[0.5px] rounded-full border shrink-0 transition-colors duration-100 ${
                            justLaunched
                              ? 'bg-white/20 border-white/30 text-white'
                              : isDarkWp
                              ? 'bg-[#26231D] border-[#C8AE7C]/35 text-[#D8C194] group-hover/row:border-[#DFC695]/65'
                              : 'bg-[#FCFBF7] border-[#DDD0B6] text-[#8E7347] group-hover/row:bg-white group-hover/row:border-[#C2A46D]'
                          }`}
                        >
                          {env.note}
                        </span>
                      )}
                    </div>
                    <div
                      className={`font-mono-tech text-[9.5px] truncate mt-0.5 pl-3.5 transition-colors duration-100 ${
                        justLaunched
                          ? 'text-emerald-100'
                          : isDarkWp
                          ? 'text-[#ABA08C] group-hover/row:text-[#D5C7AC]'
                          : 'text-[#8C7B63] group-hover/row:text-[#6B5A40]'
                      }`}
                    >
                      {formatShortHost(env.url)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => onCopyUrl(e, env.url, env.id)}
                      title="复制地址"
                      className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors duration-100 cursor-pointer ${
                        justLaunched
                          ? 'text-white hover:bg-white/15'
                          : isDarkWp
                          ? 'text-[#ABA08C] hover:bg-[#C8AE7C]/15 group-hover/row:text-[#DFC695] group-hover/row:hover:bg-white/10'
                          : 'text-[#A08E70] hover:bg-[#F3EBD9] group-hover/row:text-[#8E7347] group-hover/row:hover:bg-[#EFE4CE]'
                      }`}
                    >
                      {copiedKey === env.id ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>

                    <span className="relative w-5 h-5 flex items-center justify-center">
                      {justLaunched ? (
                        <Check className="w-3.5 h-3.5 text-white" />
                      ) : (
                        <>
                          <kbd
                            className={`font-mono-tech text-[9px] font-semibold px-1.5 py-[0.5px] rounded-full border opacity-100 group-hover/row:opacity-0 transition-opacity duration-100 ${
                              isDarkWp
                                ? 'bg-[#26231D] border-[#C8AE7C]/30 text-[#D8C194]'
                                : 'bg-[#FCFBF7] border-[#E2D6BF] text-[#967A4C]'
                            }`}
                          >
                            {idx + 1}
                          </kbd>
                          <ArrowUpRight
                            className={`w-3.5 h-3.5 absolute inset-0 m-auto pointer-events-none opacity-0 -translate-x-0.5 translate-y-0.5 group-hover/row:opacity-100 group-hover/row:translate-x-0 group-hover/row:translate-y-0 transition-[opacity,transform] duration-100 ${
                              isDarkWp ? 'text-[#DFC695]' : 'text-[#8E7347]'
                            }`}
                          />
                        </>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        </div>
      </div>,
      document.body
    );
  }
);

EnvHudPopover.displayName = 'EnvHudPopover';
