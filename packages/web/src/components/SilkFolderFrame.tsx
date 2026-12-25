import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import {
  SortableContext,
  defaultAnimateLayoutChanges,
  rectSortingStrategy,
  useSortable,
  type AnimateLayoutChanges,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Pencil, Sparkles, Trash2 } from 'lucide-react';
import {
  clampFolderCols,
  clampFolderRows,
  MAX_FOLDER_COLS,
  MAX_FOLDER_ROWS,
  MIN_FOLDER_COLS,
  MIN_FOLDER_ROWS,
} from '../hooks/actions/useFolderActions';
import type { BookmarkItem, WorkspaceFolder } from '../types';
import type { WallpaperTone } from '../utils/wallpaperTone';
import { BookmarkIcon } from './BookmarkIcon';
import { ShortcutCard } from './ShortcutCard';
export {
  FOLDER_DROPPABLE_PREFIX,
  FOLDER_SORTABLE_PREFIX,
  parseFolderDroppableId,
  parseFolderSortableId,
  toFolderDroppableId,
  toFolderSortableId,
} from '../utils/freeGrid';
import { toFolderDroppableId, toFolderSortableId } from '../utils/freeGrid';

const ANIMATE_LAYOUT_CHANGES: AnimateLayoutChanges = (args) =>
  defaultAnimateLayoutChanges({ ...args, wasDragging: true });

function f(n: number): string {
  return Number(n.toFixed(2)).toString();
}

interface SilksongBoneGeometry {
  tlBonePath: string;
  brBonePath: string;
  trFinialPath: string;
  leftWaistWingPath: string;
  rightWaistWingPath: string;
  leftWaistPipPath: string;
  rightWaistPipPath: string;
  grooveHighlightPath: string;
}

/**
 * 1:1 真实像素坐标系《空洞骑士：丝之歌》哥特镂空骨雕几何引擎（v2 原画级精修）
 * - 左上 44px 舒展主骨棘（3 枚 3.3~5.0px 大通透 evenodd 骨眼）+ ~74% 渐尖顶梁 + 一气呵成连贯至 ~77% 高度的渐尖左竖骨脊
 * - 右下 44px 交缠双蔓荆棘花卷（双波次交叠纺锤镂空长孔 + 卷叶刺芽）+ ~74% 渐尖底梁 + 连贯至 ~24% 高度的渐尖右竖骨脊
 * - 左下角 100% 悬空消散开放留白（零左下包角、零孤立断棍）；右上轻盈分叉双刺仅在多行框点缀
 * - 左右腰际双翼镂空指针徽 ◄ ► 自然贴靠在连续竖骨脊外缘
 */
function buildSilksongBoneGeometry(
  w: number,
  h: number,
  isSingleRow: boolean
): SilksongBoneGeometry {
  const cy = h / 2;
  const s = Math.min(1, Math.max(0.58, Math.min(w, h) / 148));
  const ws = isSingleRow ? Math.min(s, 0.68) : Math.min(1, s * 0.96);

  // 1. 左上主骨棘角花（44px 舒展跨度 + 大尺寸通透骨眼 + ~74% 顶梁 + 一气呵成 ~77% 连贯左竖骨脊）
  const topEndX = Math.max(60 * s, Math.min(w - 30 * s, w * 0.74));
  const topSpanX = Math.max(16 * s, topEndX - 42.0 * s);
  const leftSpineEndY = isSingleRow
    ? Math.max(46 * s, h * 0.8)
    : Math.max(64 * s, h * 0.77);
  const leftSpanY = Math.max(8 * s, leftSpineEndY - 44.0 * s);

  const tlOuter = [
    // 外翘修长哥特主弯角尖刺
    `M ${f(-2.2 * s)} ${f(-1.6 * s)}`,
    `C ${f(4.5 * s)} ${f(0.2 * s)}, ${f(12.5 * s)} ${f(4.4 * s)}, ${f(21.5 * s)} ${f(5.6 * s)}`,
    // 背侧上挑修长荆棘倒刺
    `C ${f(27.5 * s)} ${f(6.2 * s)}, ${f(33.5 * s)} ${f(3.8 * s)}, ${f(39.5 * s)} ${f(0.8 * s)}`,
    `C ${f(36.8 * s)} ${f(4.5 * s)}, ${f(36.5 * s)} ${f(6.8 * s)}, ${f(42.0 * s)} ${f(7.5 * s)}`,
    // 向右延伸 ~74% 的微起伏有机书法顶梁（渐细收尖至 0px 骨针尖）
    `C ${f(42.0 * s + topSpanX * 0.24)} ${f(8.2 * s)}, ${f(42.0 * s + topSpanX * 0.5)} ${f(7.1 * s)}, ${f(42.0 * s + topSpanX * 0.76)} ${f(8.4 * s)}`,
    `Q ${f(topEndX - topSpanX * 0.09)} ${f(9.0 * s)} ${f(topEndX)} ${f(9.4 * s)}`,
    `Q ${f(topEndX - topSpanX * 0.11)} ${f(10.1 * s)} ${f(42.0 * s + topSpanX * 0.74)} ${f(10.3 * s)}`,
    `C ${f(42.0 * s + topSpanX * 0.46)} ${f(10.5 * s)}, ${f(42.0 * s + topSpanX * 0.2)} ${f(12.8 * s)}, ${f(44.0 * s)} ${f(13.8 * s)}`,
    // 内侧饱满哥特双尖拱骨蹼（汇聚于内指骨尖齿 26.6, 26.6）
    `C ${f(34.2 * s)} ${f(14.4 * s)}, ${f(28.4 * s)} ${f(18.6 * s)}, ${f(26.6 * s)} ${f(26.6 * s)}`,
    `C ${f(18.6 * s)} ${f(28.4 * s)}, ${f(14.4 * s)} ${f(34.2 * s)}, ${f(13.8 * s)} ${f(44.0 * s)}`,
    // 一气呵成连贯向下延伸至 ~77% 高度渐尖至 0px 的左竖骨脊（左下彻底开放留白）
    `C ${f(12.6 * s)} ${f(44.0 * s + leftSpanY * 0.3)}, ${f(10.9 * s)} ${f(44.0 * s + leftSpanY * 0.68)}, ${f(9.5 * s)} ${f(leftSpineEndY)}`,
    `C ${f(8.4 * s)} ${f(44.0 * s + leftSpanY * 0.68)}, ${f(7.8 * s)} ${f(44.0 * s + leftSpanY * 0.32)}, ${f(7.6 * s)} ${f(42.0 * s)}`,
    // 左肩外侧下撇修长荆棘倒刺
    `C ${f(7.2 * s)} ${f(36.2 * s)}, ${f(4.6 * s)} ${f(34.0 * s)}, ${f(0.4 * s)} ${f(38.8 * s)}`,
    `C ${f(1.6 * s)} ${f(31.5 * s)}, ${f(5.4 * s)} ${f(26.8 * s)}, ${f(6.0 * s)} ${f(21.5 * s)}`,
    // 饱满哥特弯肩回到主刺尖
    `C ${f(4.0 * s)} ${f(14.0 * s)}, ${f(0.6 * s)} ${f(5.5 * s)}, ${f(-2.2 * s)} ${f(-1.6 * s)} Z`,
  ].join(' ');

  // 3 枚大尺寸高通透 evenodd 镂空骨孔（核心水滴孔宽 5.2px，侧翼双柳叶孔宽 4.2px，1x 视距通透如水晶骨雕）
  const tlEyelets = [
    `M ${f(8.2 * s)} ${f(8.2 * s)} C ${f(15.8 * s)} ${f(7.9 * s)}, ${f(21.8 * s)} ${f(13.5 * s)}, ${f(22.2 * s)} ${f(22.2 * s)} C ${f(13.5 * s)} ${f(21.8 * s)}, ${f(7.9 * s)} ${f(15.8 * s)}, ${f(8.2 * s)} ${f(8.2 * s)} Z`,
    `M ${f(22.6 * s)} ${f(9.4 * s)} C ${f(26.8 * s)} ${f(6.9 * s)}, ${f(33.4 * s)} ${f(7.1 * s)}, ${f(37.8 * s)} ${f(9.6 * s)} C ${f(33.4 * s)} ${f(12.3 * s)}, ${f(26.8 * s)} ${f(12.1 * s)}, ${f(22.6 * s)} ${f(9.4 * s)} Z`,
    `M ${f(9.4 * s)} ${f(22.6 * s)} C ${f(12.1 * s)} ${f(26.8 * s)}, ${f(12.3 * s)} ${f(33.4 * s)}, ${f(9.6 * s)} ${f(37.8 * s)} C ${f(7.1 * s)} ${f(33.4 * s)}, ${f(6.9 * s)} ${f(26.8 * s)}, ${f(9.4 * s)} ${f(22.6 * s)} Z`,
  ].join(' ');

  const tlBonePath = `${tlOuter} ${tlEyelets}`;

  // 2. 右下交缠双蔓荆棘花卷（复刻图 3 右下角上下交叠双纺锤镂空长孔 + 卷叶刺芽 + 连贯右竖骨脊）
  const botEndX = Math.min(w - 60 * s, Math.max(30 * s, w * 0.26));
  const rightSpineEndY = isSingleRow
    ? Math.min(h - 46 * s, h * 0.2)
    : Math.min(h - 64 * s, h * 0.24);
  const rightSpanY = Math.max(8 * s, h - 44.0 * s - rightSpineEndY);
  const hasDoubleVineLoop = w >= 245 * s;
  const hasSingleVineLoop = !hasDoubleVineLoop && w >= 185 * s;

  let brBottomArm: string;
  if (hasDoubleVineLoop) {
    brBottomArm = [
      // 第一波双蔓隆起 + 舒展外翻卷叶刺芽
      `C ${f(w - 45.5 * s)} ${f(h - 7.4 * s)}, ${f(w - 52.0 * s)} ${f(h - 4.2 * s)}, ${f(w - 59.5 * s)} ${f(h - 0.6 * s)}`,
      `C ${f(w - 57.5 * s)} ${f(h - 4.2 * s)}, ${f(w - 60.5 * s)} ${f(h - 4.8 * s)}, ${f(w - 66.5 * s)} ${f(h - 5.0 * s)}`,
      // 交缠收腰节点 + 第二波藤蔓微鼓与次级小刺芽
      `C ${f(w - 72.5 * s)} ${f(h - 5.4 * s)}, ${f(w - 76.5 * s)} ${f(h - 7.2 * s)}, ${f(w - 82.0 * s)} ${f(h - 5.6 * s)}`,
      `C ${f(w - 85.8 * s)} ${f(h - 4.5 * s)}, ${f(w - 89.2 * s)} ${f(h - 3.2 * s)}, ${f(w - 93.0 * s)} ${f(h - 2.2 * s)}`,
      `C ${f(w - 91.6 * s)} ${f(h - 4.8 * s)}, ${f(w - 95.0 * s)} ${f(h - 6.2 * s)}, ${f(w - 104.0 * s)} ${f(h - 7.8 * s)}`,
      // 合一向左渐尖至 0px 骨针尖
      `Q ${f(botEndX + (w - 104.0 * s - botEndX) * 0.38)} ${f(h - 8.6 * s)} ${f(botEndX)} ${f(h - 9.4 * s)}`,
      // 内（上）沿折返包裹两枚交缠纺锤镂空长孔
      `Q ${f(botEndX + (w - 104.0 * s - botEndX) * 0.4)} ${f(h - 10.3 * s)} ${f(w - 104.0 * s)} ${f(h - 11.2 * s)}`,
      `C ${f(w - 92.0 * s)} ${f(h - 13.0 * s)}, ${f(w - 81.0 * s)} ${f(h - 12.6 * s)}, ${f(w - 74.5 * s)} ${f(h - 11.5 * s)}`,
      `C ${f(w - 65.0 * s)} ${f(h - 14.0 * s)}, ${f(w - 52.5 * s)} ${f(h - 14.2 * s)}, ${f(w - 44.0 * s)} ${f(h - 13.8 * s)}`,
    ].join(' ');
  } else if (hasSingleVineLoop) {
    brBottomArm = [
      `C ${f(w - 45.5 * s)} ${f(h - 7.2 * s)}, ${f(w - 52.0 * s)} ${f(h - 4.4 * s)}, ${f(w - 58.5 * s)} ${f(h - 1.2 * s)}`,
      `C ${f(w - 56.8 * s)} ${f(h - 4.6 * s)}, ${f(w - 60.5 * s)} ${f(h - 5.2 * s)}, ${f(w - 74.0 * s)} ${f(h - 7.8 * s)}`,
      `Q ${f(botEndX + (w - 74.0 * s - botEndX) * 0.4)} ${f(h - 8.6 * s)} ${f(botEndX)} ${f(h - 9.4 * s)}`,
      `Q ${f(botEndX + (w - 74.0 * s - botEndX) * 0.42)} ${f(h - 10.4 * s)} ${f(w - 74.0 * s)} ${f(h - 11.4 * s)}`,
      `C ${f(w - 63.0 * s)} ${f(h - 13.8 * s)}, ${f(w - 52.0 * s)} ${f(h - 14.0 * s)}, ${f(w - 44.0 * s)} ${f(h - 13.8 * s)}`,
    ].join(' ');
  } else {
    brBottomArm = [
      `Q ${f(botEndX + (w - 41.0 * s - botEndX) * 0.45)} ${f(h - 8.2 * s)} ${f(botEndX)} ${f(h - 9.4 * s)}`,
      `Q ${f(botEndX + (w - 41.0 * s - botEndX) * 0.45)} ${f(h - 11.0 * s)} ${f(w - 44.0 * s)} ${f(h - 13.8 * s)}`,
    ].join(' ');
  }

  const brOuter = [
    // 右下外突修长主棘尖
    `M ${f(w + 2.2 * s)} ${f(h + 1.6 * s)}`,
    `C ${f(w - 4.5 * s)} ${f(h - 0.2 * s)}, ${f(w - 12.5 * s)} ${f(h - 4.4 * s)}, ${f(w - 21.5 * s)} ${f(h - 5.6 * s)}`,
    // 底侧第一片舒展荆棘刺叶
    `C ${f(w - 26.8 * s)} ${f(h - 6.2 * s)}, ${f(w - 31.8 * s)} ${f(h - 3.8 * s)}, ${f(w - 37.8 * s)} ${f(h - 0.6 * s)}`,
    `C ${f(w - 35.4 * s)} ${f(h - 4.4 * s)}, ${f(w - 36.2 * s)} ${f(h - 6.8 * s)}, ${f(w - 41.5 * s)} ${f(h - 7.4 * s)}`,
    brBottomArm,
    // 右下内侧饱满哥特双尖拱骨蹼
    `C ${f(w - 34.2 * s)} ${f(h - 14.4 * s)}, ${f(w - 28.4 * s)} ${f(h - 18.6 * s)}, ${f(w - 26.6 * s)} ${f(h - 26.6 * s)}`,
    `C ${f(w - 18.6 * s)} ${f(h - 28.4 * s)}, ${f(w - 14.4 * s)} ${f(h - 34.2 * s)}, ${f(w - 13.8 * s)} ${f(h - 44.0 * s)}`,
    // 一气呵成连贯向上延伸至 ~24% 高度渐尖至 0px 的右竖骨脊
    `C ${f(w - 12.6 * s)} ${f(h - 44.0 * s - rightSpanY * 0.3)}, ${f(w - 10.9 * s)} ${f(h - 44.0 * s - rightSpanY * 0.68)}, ${f(w - 9.5 * s)} ${f(rightSpineEndY)}`,
    `C ${f(w - 8.4 * s)} ${f(h - 44.0 * s - rightSpanY * 0.68)}, ${f(w - 7.8 * s)} ${f(h - 44.0 * s - rightSpanY * 0.32)}, ${f(w - 7.6 * s)} ${f(h - 42.0 * s)}`,
    // 右侧外翘双卷叶刺芽分枝
    `C ${f(w - 7.2 * s)} ${f(h - 36.2 * s)}, ${f(w - 4.4 * s)} ${f(h - 34.0 * s)}, ${f(w - 0.2 * s)} ${f(h - 39.2 * s)}`,
    `C ${f(w - 1.6 * s)} ${f(h - 31.5 * s)}, ${f(w - 5.4 * s)} ${f(h - 26.8 * s)}, ${f(w - 6.0 * s)} ${f(h - 21.5 * s)}`,
    `C ${f(w - 4.0 * s)} ${f(h - 14.0 * s)}, ${f(w - 0.6 * s)} ${f(h - 5.5 * s)}, ${f(w + 2.2 * s)} ${f(h + 1.6 * s)} Z`,
  ].join(' ');

  const brEyeletsList = [
    `M ${f(w - 8.2 * s)} ${f(h - 8.2 * s)} C ${f(w - 15.8 * s)} ${f(h - 7.9 * s)}, ${f(w - 21.8 * s)} ${f(h - 13.5 * s)}, ${f(w - 22.2 * s)} ${f(h - 22.2 * s)} C ${f(w - 13.5 * s)} ${f(h - 21.8 * s)}, ${f(w - 7.9 * s)} ${f(h - 15.8 * s)}, ${f(w - 8.2 * s)} ${f(h - 8.2 * s)} Z`,
    `M ${f(w - 22.6 * s)} ${f(h - 9.4 * s)} C ${f(w - 26.8 * s)} ${f(h - 6.9 * s)}, ${f(w - 33.4 * s)} ${f(h - 7.1 * s)}, ${f(w - 37.8 * s)} ${f(h - 9.6 * s)} C ${f(w - 33.4 * s)} ${f(h - 12.3 * s)}, ${f(w - 26.8 * s)} ${f(h - 12.1 * s)}, ${f(w - 22.6 * s)} ${f(h - 9.4 * s)} Z`,
    `M ${f(w - 9.4 * s)} ${f(h - 22.6 * s)} C ${f(w - 12.1 * s)} ${f(h - 26.8 * s)}, ${f(w - 12.3 * s)} ${f(h - 33.4 * s)}, ${f(w - 9.6 * s)} ${f(h - 37.8 * s)} C ${f(w - 7.1 * s)} ${f(h - 33.4 * s)}, ${f(w - 6.9 * s)} ${f(h - 26.8 * s)}, ${f(w - 9.4 * s)} ${f(h - 22.6 * s)} Z`,
  ];
  if (hasDoubleVineLoop) {
    brEyeletsList.push(
      `M ${f(w - 45.0 * s)} ${f(h - 9.4 * s)} C ${f(w - 52.0 * s)} ${f(h - 6.8 * s)}, ${f(w - 63.5 * s)} ${f(h - 6.8 * s)}, ${f(w - 71.0 * s)} ${f(h - 9.4 * s)} C ${f(w - 63.5 * s)} ${f(h - 11.8 * s)}, ${f(w - 52.0 * s)} ${f(h - 11.8 * s)}, ${f(w - 45.0 * s)} ${f(h - 9.4 * s)} Z`,
      `M ${f(w - 77.0 * s)} ${f(h - 9.3 * s)} C ${f(w - 83.0 * s)} ${f(h - 7.3 * s)}, ${f(w - 92.5 * s)} ${f(h - 7.3 * s)}, ${f(w - 99.0 * s)} ${f(h - 9.4 * s)} C ${f(w - 92.5 * s)} ${f(h - 11.2 * s)}, ${f(w - 83.0 * s)} ${f(h - 11.2 * s)}, ${f(w - 77.0 * s)} ${f(h - 9.3 * s)} Z`
    );
  } else if (hasSingleVineLoop) {
    brEyeletsList.push(
      `M ${f(w - 45.0 * s)} ${f(h - 9.4 * s)} C ${f(w - 52.0 * s)} ${f(h - 7.0 * s)}, ${f(w - 63.0 * s)} ${f(h - 7.0 * s)}, ${f(w - 70.0 * s)} ${f(h - 9.4 * s)} C ${f(w - 63.0 * s)} ${f(h - 11.6 * s)}, ${f(w - 52.0 * s)} ${f(h - 11.6 * s)}, ${f(w - 45.0 * s)} ${f(h - 9.4 * s)} Z`
    );
  }
  const brBonePath = `${brOuter} ${brEyeletsList.join(' ')}`;

  // 3. 右上角轻盈分叉双刺细梢（仅多行框点缀；1×N 单行框保持纯粹左上+右下斜对角开放长臂；左下角 100% 开放无包角！）
  const trStartX = Math.max(topEndX + 20 * s, Math.max(w * 0.83, w - 52 * s));
  const trEndY = Math.min(rightSpineEndY - 18 * s, Math.min(h * 0.19, 38 * s));
  const trFinialPath =
    !isSingleRow && trStartX < w - 20 * s && trEndY > 18 * s
      ? [
          `M ${f(trStartX)} ${f(9.4 * s)}`,
          `Q ${f(trStartX + (w - 18 * s - trStartX) * 0.58)} ${f(8.0 * s)} ${f(w - 17.5 * s)} ${f(7.5 * s)}`,
          // 第一外翘细长刺（斜挑右上）
          `C ${f(w - 11.8 * s)} ${f(6.8 * s)}, ${f(w - 6.0 * s)} ${f(4.2 * s)}, ${f(w + 0.6 * s)} ${f(1.2 * s)}`,
          `C ${f(w - 2.6 * s)} ${f(5.2 * s)}, ${f(w - 4.8 * s)} ${f(7.4 * s)}, ${f(w - 6.4 * s)} ${f(8.8 * s)}`,
          // 第二外撇细刺（斜指右外）
          `C ${f(w - 3.4 * s)} ${f(10.2 * s)}, ${f(w - 1.2 * s)} ${f(12.6 * s)}, ${f(w + 0.8 * s)} ${f(16.2 * s)}`,
          `C ${f(w - 2.8 * s)} ${f(14.0 * s)}, ${f(w - 6.0 * s)} ${f(14.0 * s)}, ${f(w - 7.5 * s)} ${f(17.5 * s)}`,
          `Q ${f(w - 8.1 * s)} ${f(17.5 * s + (trEndY - 17.5 * s) * 0.52)} ${f(w - 9.4 * s)} ${f(trEndY)}`,
          `Q ${f(w - 10.6 * s)} ${f(17.5 * s + (trEndY - 17.5 * s) * 0.45)} ${f(w - 11.8 * s)} ${f(17.0 * s)}`,
          `C ${f(w - 12.6 * s)} ${f(13.2 * s)}, ${f(w - 14.8 * s)} ${f(11.4 * s)}, ${f(w - 19.5 * s)} ${f(11.0 * s)}`,
          `Q ${f(trStartX + (w - 19.5 * s - trStartX) * 0.55)} ${f(10.2 * s)} ${f(trStartX)} ${f(9.4 * s)} Z`,
          // 右上通透小杏仁骨眼（宽 2.6px）
          `M ${f(w - 6.8 * s)} ${f(6.8 * s)} C ${f(w - 9.5 * s)} ${f(7.0 * s)}, ${f(w - 12.0 * s)} ${f(9.4 * s)}, ${f(w - 12.2 * s)} ${f(12.2 * s)} C ${f(w - 9.4 * s)} ${f(12.0 * s)}, ${f(w - 7.0 * s)} ${f(9.5 * s)}, ${f(w - 6.8 * s)} ${f(6.8 * s)} Z`,
        ].join(' ')
      : '';

  // 4. 左右腰际双翼镂空指针徽 ◄ ►（紧贴连续竖骨脊外缘 lx = 4.8*s 独立悬浮外指，竖骨脊不断裂！）
  const lx = 4.8 * s;
  const leftWaistWingPath = [
    `M ${f(lx - 11.2 * ws)} ${f(cy)}`,
    `C ${f(lx - 6.0 * ws)} ${f(cy - 2.0 * ws)}, ${f(lx - 2.2 * ws)} ${f(cy - 5.4 * ws)}, ${f(lx + 1.4 * ws)} ${f(cy - 12.2 * ws)}`,
    `Q ${f(lx + 0.6 * ws)} ${f(cy - 15.2 * ws)} ${f(lx + 0.4 * ws)} ${f(cy - 18.0 * ws)}`,
    `C ${f(lx + 1.8 * ws)} ${f(cy - 13.4 * ws)}, ${f(lx + 2.6 * ws)} ${f(cy - 8.2 * ws)}, ${f(lx + 1.8 * ws)} ${f(cy - 4.6 * ws)}`,
    `C ${f(lx + 1.2 * ws)} ${f(cy - 2.0 * ws)}, ${f(lx + 1.6 * ws)} ${f(cy - 0.6 * ws)}, ${f(lx + 2.4 * ws)} ${f(cy)}`,
    `C ${f(lx + 1.6 * ws)} ${f(cy + 0.6 * ws)}, ${f(lx + 1.2 * ws)} ${f(cy + 2.0 * ws)}, ${f(lx + 1.8 * ws)} ${f(cy + 4.6 * ws)}`,
    `C ${f(lx + 2.6 * ws)} ${f(cy + 8.2 * ws)}, ${f(lx + 1.8 * ws)} ${f(cy + 13.4 * ws)}, ${f(lx + 0.4 * ws)} ${f(cy + 18.0 * ws)}`,
    `Q ${f(lx + 0.6 * ws)} ${f(cy + 15.2 * ws)} ${f(lx + 1.4 * ws)} ${f(cy + 12.2 * ws)}`,
    `C ${f(lx - 2.2 * ws)} ${f(cy + 5.4 * ws)}, ${f(lx - 6.0 * ws)} ${f(cy + 2.0 * ws)}, ${f(lx - 11.2 * ws)} ${f(cy)} Z`,
    // 高通透镂空菱核骨眼（宽 4.2px）
    `M ${f(lx - 6.4 * ws)} ${f(cy)} L ${f(lx - 1.6 * ws)} ${f(cy - 3.8 * ws)} L ${f(lx + 1.6 * ws)} ${f(cy)} L ${f(lx - 1.6 * ws)} ${f(cy + 3.8 * ws)} Z`,
  ].join(' ');
  const leftWaistPipPath = `M ${f(lx - 3.2 * ws)} ${f(cy)} L ${f(lx - 1.6 * ws)} ${f(cy - 1.4 * ws)} L ${f(lx)} ${f(cy)} L ${f(lx - 1.6 * ws)} ${f(cy + 1.4 * ws)} Z`;

  const rx = w - 4.8 * s;
  const rightWaistWingPath = [
    `M ${f(rx + 11.2 * ws)} ${f(cy)}`,
    `C ${f(rx + 6.0 * ws)} ${f(cy - 2.0 * ws)}, ${f(rx + 2.2 * ws)} ${f(cy - 5.4 * ws)}, ${f(rx - 1.4 * ws)} ${f(cy - 12.2 * ws)}`,
    `Q ${f(rx - 0.6 * ws)} ${f(cy - 15.2 * ws)} ${f(rx - 0.4 * ws)} ${f(cy - 18.0 * ws)}`,
    `C ${f(rx - 1.8 * ws)} ${f(cy - 13.4 * ws)}, ${f(rx - 2.6 * ws)} ${f(cy - 8.2 * ws)}, ${f(rx - 1.8 * ws)} ${f(cy - 4.6 * ws)}`,
    `C ${f(rx - 1.2 * ws)} ${f(cy - 2.0 * ws)}, ${f(rx - 1.6 * ws)} ${f(cy - 0.6 * ws)}, ${f(rx - 2.4 * ws)} ${f(cy)}`,
    `C ${f(rx - 1.6 * ws)} ${f(cy + 0.6 * ws)}, ${f(rx - 1.2 * ws)} ${f(cy + 2.0 * ws)}, ${f(rx - 1.8 * ws)} ${f(cy + 4.6 * ws)}`,
    `C ${f(rx - 2.6 * ws)} ${f(cy + 8.2 * ws)}, ${f(rx - 1.8 * ws)} ${f(cy + 13.4 * ws)}, ${f(rx - 0.4 * ws)} ${f(cy + 18.0 * ws)}`,
    `Q ${f(rx - 0.6 * ws)} ${f(cy + 15.2 * ws)} ${f(rx - 1.4 * ws)} ${f(cy + 12.2 * ws)}`,
    `C ${f(rx + 2.2 * ws)} ${f(cy + 5.4 * ws)}, ${f(rx + 6.0 * ws)} ${f(cy + 2.0 * ws)}, ${f(rx + 11.2 * ws)} ${f(cy)} Z`,
    `M ${f(rx + 6.4 * ws)} ${f(cy)} L ${f(rx + 1.6 * ws)} ${f(cy - 3.8 * ws)} L ${f(rx - 1.6 * ws)} ${f(cy)} L ${f(rx + 1.6 * ws)} ${f(cy + 3.8 * ws)} Z`,
  ].join(' ');
  const rightWaistPipPath = `M ${f(rx + 3.2 * ws)} ${f(cy)} L ${f(rx + 1.6 * ws)} ${f(cy - 1.4 * ws)} L ${f(rx)} ${f(cy)} L ${f(rx + 1.6 * ws)} ${f(cy + 1.4 * ws)} Z`;

  // 5. 沿连贯骨雕脊线流淌的金属丝魂流光轨（仅在 :hover / drop-over / resizing 激活）
  const grooveHighlightPath = [
    `M ${f(9.5 * s)} ${f(leftSpineEndY)} L ${f(10.2 * s)} ${f(30 * s)} Q ${f(12.0 * s)} ${f(12.0 * s)} ${f(32 * s)} ${f(9.8 * s)} L ${f(topEndX)} ${f(9.4 * s)}`,
    `M ${f(w - 9.5 * s)} ${f(rightSpineEndY)} L ${f(w - 10.2 * s)} ${f(h - 30 * s)} Q ${f(w - 12.0 * s)} ${f(h - 12.0 * s)} ${f(w - 32 * s)} ${f(h - 9.8 * s)} L ${f(botEndX)} ${f(h - 9.4 * s)}`,
  ].join(' ');

  return {
    tlBonePath,
    brBonePath,
    trFinialPath,
    leftWaistWingPath,
    rightWaistWingPath,
    leftWaistPipPath,
    rightWaistPipPath,
    grooveHighlightPath,
  };
}

/** `1×N` 单行模式专用：1:1 复刻图 1 `◄ START GAME ►` 的严格左右对称镂空微翼侧针徽（三色阶立体金属骨瓷渐变） */
const SilksongInlineFlankSvg: React.FC<{
  side: 'left' | 'right';
  gradId: string;
}> = React.memo(({ side, gradId }) => {
  const flankBoneGradId = `${gradId}-flank-${side}`;
  return (
    <svg
      className="w-[38px] h-[12px] shrink-0 pointer-events-none overflow-visible"
      viewBox="0 0 42 14"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={flankBoneGradId} x1="100%" y1="15%" x2="0%" y2="85%">
          <stop offset="0%" stopColor="var(--silk-bone-hi)" />
          <stop offset="46%" stopColor="var(--silk-bone)" />
          <stop offset="100%" stopColor="var(--silk-bone-lo)" />
        </linearGradient>
      </defs>
      <g transform={side === 'right' ? 'translate(42, 0) scale(-1, 1)' : undefined}>
        {/* 底层 0.6px 珠光暖白 / 暖曜石浮雕托底微边 */}
        <path
          fill="var(--silk-bone-rim)"
          stroke="var(--silk-bone-rim)"
          strokeWidth="0.6"
          strokeLinejoin="round"
          transform="translate(0, 0.4)"
          fillRule="evenodd"
          d="M 0 7 Q 13 6.2 26 6.1 L 26 7.9 Q 13 7.8 0 7 Z M 23.5 7 C 28.2 5.4, 31.8 3.2, 35.8 0.5 C 34.8 3.4, 34.6 5.2, 35.6 6.0 C 37.2 6.6, 39.2 6.8, 41.2 7 C 39.2 7.2, 37.2 7.4, 35.6 8.0 C 34.6 8.8, 34.8 10.6, 35.8 13.5 C 31.8 10.8, 28.2 8.6, 23.5 7 Z M 28.2 7 L 32.2 4.3 L 35.4 7 L 32.2 9.7 Z"
        />
        {/* 向外射出渐尖至 0px 的纺丝横针 */}
        <path
          fill={`url(#${flankBoneGradId})`}
          d="M 0 7 Q 13 6.2 26 6.1 L 26 7.9 Q 13 7.8 0 7 Z"
        />
        {/* 镂空菱核双翼指针微徽 ◄ */}
        <path
          fill={`url(#${flankBoneGradId})`}
          fillRule="evenodd"
          d="M 23.5 7 C 28.2 5.4, 31.8 3.2, 35.8 0.5 C 34.8 3.4, 34.6 5.2, 35.6 6.0 C 37.2 6.6, 39.2 6.8, 41.2 7 C 39.2 7.2, 37.2 7.4, 35.6 8.0 C 34.6 8.8, 34.8 10.6, 35.8 13.5 C 31.8 10.8, 28.2 8.6, 23.5 7 Z M 28.2 7 L 32.2 4.3 L 35.4 7 L 32.2 9.7 Z"
        />
        <polygon
          className="silk-crest-diamond"
          points="30.6,7 32.2,5.7 33.8,7 32.2,8.3"
          fill="var(--silk-core)"
        />
      </g>
    </svg>
  );
});

SilksongInlineFlankSvg.displayName = 'SilksongInlineFlankSvg';

const SPOOL_NEEDLES_PATH =
  'M 1 11.2 Q 44 10.2 82 10.0 L 82 12.2 Q 44 12.0 1 11.2 Z M 259 11.2 Q 216 10.2 178 10.0 L 178 12.2 Q 216 12.0 259 11.2 Z';

const SPOOL_LEFT_WING_PATH = [
  'M 121.5 9.8 C 115.0 7.2, 105.0 6.2, 91.5 7.4 C 96.5 8.8, 101.5 9.4, 106.0 9.6 C 95.0 9.4, 83.5 9.8, 72.0 11.2 C 84.5 12.2, 96.5 12.6, 107.0 12.2 C 100.0 13.4, 92.5 14.8, 86.0 16.4 C 99.5 15.8, 112.0 14.2, 121.8 12.0 Z',
  'M 116.5 10.6 C 109.5 9.6, 101.0 9.6, 94.5 10.6 C 101.5 11.5, 109.5 11.5, 116.5 10.6 Z',
].join(' ');

const SPOOL_RIGHT_WING_PATH = [
  'M 138.5 9.8 C 145.0 7.2, 155.0 6.2, 168.5 7.4 C 163.5 8.8, 158.5 9.4, 154.0 9.6 C 165.0 9.4, 176.5 9.8, 188.0 11.2 C 175.5 12.2, 163.5 12.6, 153.0 12.2 C 160.0 13.4, 167.5 14.8, 174.0 16.4 C 160.5 15.8, 148.0 14.2, 138.2 12.0 Z',
  'M 143.5 10.6 C 150.5 9.6, 159.0 9.6, 165.5 10.6 C 158.5 11.5, 150.5 11.5, 143.5 10.6 Z',
].join(' ');

const SPOOL_CREST_RING_PATH = [
  'M 130 21.4 C 129.4 18.8, 129.0 17.0, 128.4 15.8',
  'C 123.0 14.8, 120.2 10.4, 122.4 5.6',
  'C 123.6 3.0, 126.0 1.2, 128.8 0.4',
  'C 126.4 2.4, 125.0 5.0, 125.2 7.8',
  'C 125.4 11.2, 127.6 13.4, 130.4 13.4',
  'C 133.4 13.4, 135.4 10.8, 135.0 7.4',
  'C 134.6 4.4, 132.4 2.4, 129.6 1.8',
  'C 133.6 1.4, 137.2 3.8, 138.0 7.8',
  'C 139.0 12.0, 136.0 15.0, 131.6 15.8',
  'C 131.0 17.0, 130.6 18.8, 130 21.4 Z',
].join(' ');

const SPOOL_ALL_RIM_PATH = [
  SPOOL_NEEDLES_PATH,
  SPOOL_LEFT_WING_PATH,
  SPOOL_RIGHT_WING_PATH,
  SPOOL_CREST_RING_PATH,
].join(' ');

/** 多行模式专用：1:1 复刻图 2 `SELECT PROFILE` 底饰——流线不对称大黄蜂新月双角丝环 + 三层柔美后掠羽翼卷叶 + 超长渐尖横针 */
const SilksongSpoolCrestSvg: React.FC<{
  gradId: string;
}> = React.memo(({ gradId }) => {
  const crestBodyGradId = `${gradId}-crest-body`;
  const crestNeedleGradId = `${gradId}-crest-needle`;
  return (
    <svg
      className="w-[90%] max-w-[254px] h-[16px] shrink-0 pointer-events-none overflow-visible"
      viewBox="0 0 260 22"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={crestBodyGradId} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="var(--silk-bone-hi)" />
          <stop offset="48%" stopColor="var(--silk-bone)" />
          <stop offset="100%" stopColor="var(--silk-bone-lo)" />
        </linearGradient>
        <linearGradient id={crestNeedleGradId} x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="var(--silk-bone-lo)" />
          <stop offset="32%" stopColor="var(--silk-bone)" />
          <stop offset="50%" stopColor="var(--silk-bone-hi)" />
          <stop offset="68%" stopColor="var(--silk-bone)" />
          <stop offset="100%" stopColor="var(--silk-bone-lo)" />
        </linearGradient>
      </defs>

      {/* 底层 0.6px 珠光暖白 / 暖曜石浮雕托底微边 */}
      <path
        d={SPOOL_ALL_RIM_PATH}
        fill="var(--silk-bone-rim)"
        fillRule="evenodd"
        stroke="var(--silk-bone-rim)"
        strokeWidth="0.6"
        strokeLinejoin="round"
        transform="translate(0, 0.45)"
      />

      {/* 左右两侧一气呵成渐尖至 0px 的超长纺丝横针 */}
      <path fill={`url(#${crestNeedleGradId})`} d={SPOOL_NEEDLES_PATH} />

      {/* 左侧紧贴中环生长的三层流线后掠羽翼卷叶（含柳叶镂空细缝） */}
      <path
        fill={`url(#${crestBodyGradId})`}
        fillRule="evenodd"
        d={SPOOL_LEFT_WING_PATH}
      />

      {/* 右侧镜像三层流线后掠羽翼卷叶 */}
      <path
        fill={`url(#${crestBodyGradId})`}
        fillRule="evenodd"
        d={SPOOL_RIGHT_WING_PATH}
      />

      {/* 中央流线型不对称大黄蜂新月双角旋卷丝环 + 下垂中轴细骨针 */}
      <path
        fill={`url(#${crestBodyGradId})`}
        fillRule="evenodd"
        d={SPOOL_CREST_RING_PATH}
      />

      {/* 镂空丝环内嵌悬浮绯红/香槟金菱芯 + 斜掠新月弧丝 */}
      <polygon
        className="silk-crest-diamond"
        points="130,5.2 133.2,8.9 130,12.4 126.8,8.9"
        fill="var(--silk-core)"
      />
      <path
        d="M 124.2 10.4 Q 130 7.2 135.8 9.2"
        fill="none"
        stroke="var(--silk-bright)"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
    </svg>
  );
});

SilksongSpoolCrestSvg.displayName = 'SilksongSpoolCrestSvg';

const SilksongBorderSvg: React.FC<{
  w: number;
  h: number;
  gradId: string;
  isSingleRow: boolean;
}> = React.memo(({ w, h, gradId, isSingleRow }) => {
  const geo = useMemo(
    () => buildSilksongBoneGeometry(w, h, isSingleRow),
    [w, h, isSingleRow]
  );

  const mainStaticBones = useMemo(
    () => [geo.tlBonePath, geo.brBonePath, geo.trFinialPath].filter(Boolean).join(' '),
    [geo]
  );

  const tlBoneGradId = `${gradId}-bone-tl`;
  const brBoneGradId = `${gradId}-bone-br`;
  const wingBoneGradId = `${gradId}-bone-wing`;

  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden="true"
    >
      <defs>
        {/* 立体三色阶金属骨瓷渐变：宽角蹼浅香槟/暖象牙高光 → 主体 → 0px 骨针尖深古铜/哑光金压重收锋 */}
        <linearGradient id={tlBoneGradId} x1="3%" y1="3%" x2="96%" y2="96%">
          <stop offset="0%" stopColor="var(--silk-bone-hi)" />
          <stop offset="44%" stopColor="var(--silk-bone)" />
          <stop offset="100%" stopColor="var(--silk-bone-lo)" />
        </linearGradient>
        <linearGradient id={brBoneGradId} x1="97%" y1="97%" x2="4%" y2="4%">
          <stop offset="0%" stopColor="var(--silk-bone-hi)" />
          <stop offset="44%" stopColor="var(--silk-bone)" />
          <stop offset="100%" stopColor="var(--silk-bone-lo)" />
        </linearGradient>
        <linearGradient id={wingBoneGradId} x1="18%" y1="0%" x2="82%" y2="100%">
          <stop offset="0%" stopColor="var(--silk-bone-hi)" />
          <stop offset="48%" stopColor="var(--silk-bone)" />
          <stop offset="100%" stopColor="var(--silk-bone-lo)" />
        </linearGradient>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--silk-irid-1)" />
          <stop offset="25%" stopColor="var(--silk-irid-2)" />
          <stop offset="50%" stopColor="var(--silk-irid-3)" />
          <stop offset="75%" stopColor="var(--silk-irid-4)" />
          <stop offset="100%" stopColor="var(--silk-irid-5)" />
        </linearGradient>
      </defs>

      {/* 底层 0.75px 珠光暖白（亮态）/ 暖曜石（暗态）立体浮雕托底微边（0 filter: drop-shadow 离屏损耗） */}
      <path
        d={mainStaticBones}
        fill="var(--silk-bone-rim)"
        fillRule="evenodd"
        stroke="var(--silk-bone-rim)"
        strokeWidth="0.75"
        strokeLinejoin="round"
        transform="translate(0, 0.5)"
      />

      {/* 主层变粗细哥特骨雕实体轮廓 + 三色阶立体香槟骨瓷金属渐变 + 大尺寸通透 evenodd 镂空骨眼 */}
      <path d={geo.tlBonePath} fill={`url(#${tlBoneGradId})`} fillRule="evenodd" />
      <path d={geo.brBonePath} fill={`url(#${brBoneGradId})`} fillRule="evenodd" />
      {geo.trFinialPath && (
        <path d={geo.trFinialPath} fill={`url(#${wingBoneGradId})`} fillRule="evenodd" />
      )}

      {/* 沿连贯骨雕脊线流淌的金属丝魂流光轨（空闲态 0 动画，仅在悬停/拖入/缩放时激活） */}
      <path
        className="silk-fluid-soft"
        d={geo.grooveHighlightPath}
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        className="silk-fluid-core"
        d={geo.grooveHighlightPath}
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth="1.35"
        strokeLinecap="round"
      />

      {/* 左腰际镂空双翼指针徽 ◄（贴靠连续左竖骨脊外缘，悬停向外 translate3d 张翼点亮） */}
      <g className="silk-waist-left">
        <path
          d={geo.leftWaistWingPath}
          fill="var(--silk-bone-rim)"
          fillRule="evenodd"
          stroke="var(--silk-bone-rim)"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
        <path d={geo.leftWaistWingPath} fill={`url(#${wingBoneGradId})`} fillRule="evenodd" />
        <path d={geo.leftWaistPipPath} fill="var(--silk-core)" />
      </g>

      {/* 右腰际镂空双翼指针徽 ►（贴靠连续右竖骨脊外缘，悬停向外 translate3d 张翼点亮） */}
      <g className="silk-waist-right">
        <path
          d={geo.rightWaistWingPath}
          fill="var(--silk-bone-rim)"
          fillRule="evenodd"
          stroke="var(--silk-bone-rim)"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
        <path d={geo.rightWaistWingPath} fill={`url(#${wingBoneGradId})`} fillRule="evenodd" />
        <path d={geo.rightWaistPipPath} fill="var(--silk-core)" />
      </g>
    </svg>
  );
});

SilksongBorderSvg.displayName = 'SilksongBorderSvg';

/** 1:1 复刻原版《丝之歌》哥特镂空骨雕阵盘的半透跟随浮层（零矩形黑框） */
export const DragOverlayFolder: React.FC<{
  folder: WorkspaceFolder;
  items: BookmarkItem[];
  compact: boolean;
  width?: number;
  height?: number;
  wallpaperTone?: WallpaperTone;
}> = React.memo(({ folder, items, compact, width, height, wallpaperTone = 'light' }) => {
  const isDarkWp = wallpaperTone === 'dark';
  const activeCols = clampFolderCols(folder.cols);
  const activeRows = clampFolderRows(folder.rows);
  const totalSlots = Math.max(activeCols * activeRows, items.length);
  const emptyCount = Math.max(0, totalSlots - items.length);
  const overlayW = Math.max(150, Math.round(width ?? activeCols * (compact ? 74 : 84)));
  const overlayH = Math.max(130, Math.round(height ?? activeRows * (compact ? 84 : 96)));

  const isSingleRow = activeRows === 1;

  return (
    <div
      data-wp-tone={wallpaperTone}
      data-accent={folder.accent ?? 'crimson'}
      data-resizing="true"
      style={{
        width: `${overlayW}px`,
        height: `${overlayH}px`,
        transform: 'scale(1.015)',
      }}
      className={`silksong-frame cursor-grabbing select-none relative px-3.5 flex flex-col opacity-85 ${
        isSingleRow ? 'pt-[13px] pb-[8px]' : 'pt-[16px] pb-[12px]'
      }`}
    >
      <div className="silksong-veil-clip absolute inset-[10px] rounded-[18px] pointer-events-none overflow-hidden" />

      <SilksongBorderSvg
        w={overlayW}
        h={overlayH}
        gradId={`silk-drag-${folder.id}`}
        isSingleRow={isSingleRow}
      />

      {/* 顶部《丝之歌》古典雕刻标题 + 对称侧针 / 新月双角三叠羽翼纹章 */}
      <div
        className={`relative z-10 flex flex-col items-center justify-center shrink-0 ${
          isSingleRow ? 'mb-1' : 'mb-1.5'
        }`}
      >
        <div className="inline-flex items-center justify-center gap-2">
          {isSingleRow && (
            <SilksongInlineFlankSvg side="left" gradId={`silk-drag-${folder.id}`} />
          )}
          <span
            className="silksong-title-serif text-[12.5px] font-semibold tracking-[0.14em] truncate max-w-[144px]"
            style={{ color: 'var(--silk-ink)' }}
          >
            {folder.title}
          </span>
          {isSingleRow && (
            <SilksongInlineFlankSvg side="right" gradId={`silk-drag-${folder.id}`} />
          )}
        </div>
        {!isSingleRow && <SilksongSpoolCrestSvg gradId={`silk-drag-${folder.id}`} />}
      </div>

      <div
        className="silksong-inner-grid relative z-10 flex-1 min-h-0 overflow-hidden grid gap-x-1.5 gap-y-1.5 justify-items-center content-start"
        style={{
          gridTemplateColumns: `repeat(${activeCols}, minmax(0, 1fr))`,
        }}
      >
        {items.slice(0, activeCols * activeRows).map((bm) => (
          <div key={bm.id} className="flex flex-col items-center text-center">
            <div className="tech-tile relative overflow-hidden flex items-center justify-center w-[48px] h-[48px] rounded-[13px]">
              <div className="hud-corners" />
              <div className="relative z-10">
                <BookmarkIcon
                  iconType={bm.iconType}
                  iconValue={bm.iconValue}
                  accentColor={bm.accentColor}
                  size="md"
                />
              </div>
            </div>
            <div
              className={`mt-1 max-w-[66px] px-1 font-display font-semibold text-[11px] truncate leading-tight ${
                isDarkWp ? 'tile-label-dark' : 'tile-label-light'
              }`}
            >
              {bm.title}
            </div>
          </div>
        ))}

        {Array.from({ length: emptyCount }).map((_, idx) => (
          <div key={`ov-slot-${idx}`} className="flex flex-col items-center">
            <div className="silksong-empty-slot w-[48px] h-[48px] flex items-center justify-center">
              <span className="silksong-slot-pip" />
            </div>
            <span className="mt-1 text-[11px] opacity-0 select-none leading-tight">-</span>
          </div>
        ))}
      </div>
    </div>
  );
});

DragOverlayFolder.displayName = 'DragOverlayFolder';

interface Props {
  folder: WorkspaceFolder;
  items: BookmarkItem[];
  maxGridCols: number;
  gridCol?: number;
  gridRow?: number;
  compact: boolean;
  vividHover: boolean;
  wallpaperTone: WallpaperTone;
  isAnyDragging: boolean;
  isDropTarget: boolean;
  waveClass?: string;
  waveDelayMs?: number;
  onEditItem: (item: BookmarkItem) => void;
  onLaunchItem: (title: string, url: string, badge?: string) => void;
  onTileContextMenu: (e: React.MouseEvent, item: BookmarkItem) => void;
  onRenameFolder: (folderId: string, nextTitle: string) => void;
  onResizeFolder: (
    folderId: string,
    cols: number,
    rows: number,
    maxColsOverride?: number
  ) => void;
  onToggleAccent: (folderId: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onQuickAddNode: (folderId: string) => void;
}

interface FrameSize {
  width: number;
  height: number;
}

const SilkFolderFrameInner: React.FC<Props> = ({
  folder,
  items,
  maxGridCols,
  gridCol,
  gridRow,
  compact,
  vividHover,
  wallpaperTone,
  isAnyDragging,
  isDropTarget,
  waveClass = '',
  waveDelayMs = 0,
  onEditItem,
  onLaunchItem,
  onTileContextMenu,
  onRenameFolder,
  onResizeFolder,
  onToggleAccent,
  onDeleteFolder,
  onQuickAddNode,
}) => {
  const sortableId = toFolderSortableId(folder.id);
  const droppableId = toFolderDroppableId(folder.id);

  const {
    attributes: sortableAttributes,
    listeners: sortableListeners,
    setNodeRef: setSortableNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: sortableId,
    animateLayoutChanges: ANIMATE_LAYOUT_CHANGES,
  });

  const { setNodeRef: setDroppableNodeRef, isOver } = useDroppable({
    id: droppableId,
    disabled: isDragging,
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pointerPosRef = useRef<{ clientX: number; clientY: number }>({
    clientX: 0,
    clientY: 0,
  });
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  const [size, setSize] = useState<FrameSize>({ width: 320, height: 340 });
  const [previewDims, setPreviewDims] = useState<{ cols: number; rows: number } | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(folder.title);

  const activeCols = previewDims ? previewDims.cols : clampFolderCols(folder.cols);
  const activeRows = previewDims ? previewDims.rows : clampFolderRows(folder.rows);
  const effectiveColSpan = Math.max(1, Math.min(activeCols, maxGridCols));
  const isResizing = previewDims !== null;
  const dropHighlighted = !isDragging && (isDropTarget || (isOver && isAnyDragging));

  const setOuterRef = useCallback(
    (node: HTMLDivElement | null) => {
      setSortableNodeRef(node);
    },
    [setSortableNodeRef]
  );

  const setInnerRef = useCallback(
    (node: HTMLDivElement | null) => {
      setDroppableNodeRef(node);
      containerRef.current = node;
    },
    [setDroppableNodeRef]
  );

  useEffect(() => {
    setTitleDraft(folder.title);
  }, [folder.title]);

  useEffect(() => {
    if (editingTitle) {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }
  }, [editingTitle]);

  useEffect(() => {
    const el = surfaceRef.current ?? containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const w = Math.max(82, Math.round(el.offsetWidth));
      const h = Math.max(82, Math.round(el.offsetHeight));
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(
    () => () => {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
    },
    []
  );

  const itemIds = useMemo(() => items.map((b) => b.id), [items]);
  const totalSlots = Math.max(activeCols * activeRows, items.length);
  const emptyCount = Math.max(0, totalSlots - items.length);

  const cancelPendingRaf = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const resetTilt = useCallback(() => {
    cancelPendingRaf();
    rectRef.current = null;
    const surface = surfaceRef.current;
    if (surface) {
      delete surface.dataset.tracking;
      surface.style.transform = '';
    }
  }, [cancelPendingRaf]);

  useEffect(() => cancelPendingRaf, [cancelPendingRaf]);

  useEffect(() => {
    if (isDragging || isAnyDragging || isResizing) {
      resetTilt();
    }
  }, [isDragging, isAnyDragging, isResizing, resetTilt]);

  const handleSurfaceMouseEnter = useCallback(() => {
    if (isDragging || isAnyDragging || isResizing) return;
    rectRef.current = containerRef.current?.getBoundingClientRect() ?? null;
  }, [isDragging, isAnyDragging, isResizing]);

  const handleSurfaceMouseMove = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (isDragging || isAnyDragging || isResizing) return;
      // 排除已 Portal 到 document.body 的内部 EnvHudPopover 合成冒泡事件
      if (!containerRef.current?.contains(e.target as Node)) return;
      if (!rectRef.current) {
        rectRef.current = containerRef.current.getBoundingClientRect();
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
        const tiltMax = vividHover ? 5.2 : 3;
        const liftY = vividHover ? -3.5 : -1.8;
        const scaleVal = vividHover ? 1.015 : 1.008;
        const rotY = (px - 0.5) * tiltMax * 2;
        const rotX = (0.5 - py) * tiltMax * 2;
        el.style.transform = `perspective(860px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(${liftY}px) scale(${scaleVal})`;
      });
    },
    [isDragging, isAnyDragging, isResizing, vividHover]
  );

  // 允许按住阵盘标题栏/边框/空白处像普通图标一样拖动整个阵盘；点击内部卡片或按钮时不拦截
  const handleFolderPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (editingTitle || isResizing) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          '[data-ktab-tile="true"], [data-no-folder-drag="true"], input, textarea'
        )
      ) {
        return;
      }
      sortableListeners?.onPointerDown?.(e);
    },
    [editingTitle, isResizing, sortableListeners]
  );

  const handleResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      resizeCleanupRef.current?.();

      const startX = e.clientX;
      const startY = e.clientY;
      const baseCols = clampFolderCols(folder.cols);
      const baseRows = clampFolderRows(folder.rows);
      const hostEl = surfaceRef.current ?? containerRef.current;
      const cellStepX =
        hostEl && baseCols > 0
          ? Math.max(56, Math.round(hostEl.offsetWidth / baseCols))
          : compact
          ? 74
          : 84;
      const cellStepY =
        hostEl && baseRows > 0
          ? Math.max(72, Math.round(hostEl.offsetHeight / baseRows))
          : compact
          ? 96
          : 108;

      let latestCols = baseCols;
      let latestRows = baseRows;
      setPreviewDims({ cols: baseCols, rows: baseRows });

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const nextCols = clampFolderCols(baseCols + Math.round(dx / cellStepX));
        const nextRows = clampFolderRows(baseRows + Math.round(dy / cellStepY));
        if (nextCols !== latestCols || nextRows !== latestRows) {
          latestCols = nextCols;
          latestRows = nextRows;
          setPreviewDims({ cols: nextCols, rows: nextRows });
        }
      };

      const cleanupListeners = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (resizeCleanupRef.current === cleanupListeners) {
          resizeCleanupRef.current = null;
        }
      };

      function onUp() {
        cleanupListeners();
        setPreviewDims(null);
        if (latestCols !== baseCols || latestRows !== baseRows) {
          onResizeFolder(folder.id, latestCols, latestRows, maxGridCols);
        }
      }

      resizeCleanupRef.current = cleanupListeners;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [folder.id, folder.cols, folder.rows, compact, maxGridCols, onResizeFolder]
  );

  const commitTitle = useCallback(() => {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== folder.title) {
      onRenameFolder(folder.id, trimmed);
    } else {
      setTitleDraft(folder.title);
    }
  }, [titleDraft, folder.id, folder.title, onRenameFolder]);

  const { width: w, height: h } = size;
  const gradId = `silk-irid-${folder.id}`;

  const clampedGridCol =
    gridCol !== undefined
      ? Math.max(0, Math.min(gridCol, Math.max(0, maxGridCols - effectiveColSpan)))
      : undefined;

  const outerStyle: React.CSSProperties = {
    gridColumn:
      clampedGridCol !== undefined
        ? `${clampedGridCol + 1} / span ${effectiveColSpan}`
        : `span ${effectiveColSpan} / span ${effectiveColSpan}`,
    gridRow:
      gridRow !== undefined
        ? `${gridRow + 1} / span ${activeRows}`
        : `span ${activeRows} / span ${activeRows}`,
    transform: gridCol !== undefined ? undefined : CSS.Translate.toString(transform),
    transition: gridCol !== undefined ? undefined : transition ?? undefined,
    zIndex: isDragging ? 25 : isResizing ? 35 : 2,
    '--tile-delay': `${waveDelayMs}ms`,
  } as React.CSSProperties;

  const isSingleRow = activeRows === 1;

  return (
    <div
      ref={setOuterRef}
      data-folder-frame-id={folder.id}
      style={outerStyle}
      className={`min-w-0 w-full h-full ${waveClass}`}
    >
      <section
        ref={setInnerRef}
        {...sortableAttributes}
        onPointerDown={handleFolderPointerDown}
        onKeyDown={(e) => {
          sortableListeners?.onKeyDown?.(e);
        }}
        onMouseEnter={handleSurfaceMouseEnter}
        onMouseMove={handleSurfaceMouseMove}
        onMouseLeave={resetTilt}
        data-accent={folder.accent ?? 'crimson'}
        data-vivid-hover={vividHover ? 'true' : 'false'}
        data-drop-over={dropHighlighted ? 'true' : 'false'}
        data-resizing={isResizing ? 'true' : 'false'}
        className={`silksong-frame group/folder relative w-full h-full cursor-grab active:cursor-grabbing touch-none ${
          isDragging ? 'opacity-20' : ''
        }`}
      >
        {/* 内层 3D 物理倾斜视觉体（严格锁定 h-full 贴合 span R 轨道高，绝不撑歪桌面等高行！） */}
        <div
          ref={surfaceRef}
          className={`silksong-surface relative w-full h-full px-4 flex flex-col ${
            isSingleRow ? 'pt-[12px] pb-[7px]' : 'pt-[16px] pb-[14px]'
          }`}
        >
          {/* 烟熏黑曜/温润羊皮羽化底纱 + 悬停对角菱格暗纹 + 游标聚光 + 扫光光刃（0 backdrop-filter） */}
          <div className="silksong-veil-clip absolute inset-[10px] rounded-[18px] pointer-events-none overflow-hidden">
            <div className="silksong-cursor-glow absolute inset-0 pointer-events-none" />
            <div className="tile-hover-sheen" />
          </div>

          {/* 1:1 真实像素重绘《丝之歌》哥特镂空骨雕边框 + 左右双翼指针徽 */}
          <SilksongBorderSvg w={w} h={h} gradId={gradId} isSingleRow={isSingleRow} />

          {/* 顶部《丝之歌》古典雕刻标题区 + 单行对称侧翼徽 / 多行流线新月三叠羽翼纹章 */}
          <div
            title="按住拖动文件夹位置 · 双击标题重命名"
            className={`relative z-10 flex flex-col items-center justify-center shrink-0 ${
              isSingleRow ? 'mb-0 min-h-[16px]' : 'mb-0 min-h-[28px]'
            }`}
          >
            <div className="inline-flex items-center justify-center gap-2 max-w-full">
              {isSingleRow && !editingTitle && (
                <SilksongInlineFlankSvg side="left" gradId={gradId} />
              )}

              {editingTitle ? (
                <input
                  ref={titleInputRef}
                  value={titleDraft}
                  maxLength={32}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={commitTitle}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      commitTitle();
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setTitleDraft(folder.title);
                      setEditingTitle(false);
                    }
                  }}
                  className="silksong-title-serif w-28 text-center text-xs font-semibold rounded-md px-2 py-0.5 outline-none"
                  style={{
                    color: 'var(--silk-ink)',
                    background: 'rgba(var(--silk-veil-rgb), 0.92)',
                    border: '1px solid var(--silk-bone)',
                  }}
                />
              ) : (
                <span
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingTitle(true);
                  }}
                  className="silksong-title-serif text-[12.5px] font-semibold tracking-[0.14em] truncate max-w-[156px] leading-tight"
                  style={{ color: 'var(--silk-ink)' }}
                >
                  {folder.title}
                </span>
              )}

              {isSingleRow && !editingTitle && (
                <SilksongInlineFlankSvg side="right" gradId={gradId} />
              )}
            </div>

            {!isSingleRow && <SilksongSpoolCrestSvg gradId={gradId} />}

            {/* 右上悬停微雕工具栏：重命名 / 切换丝环核色 / 解散文件夹 */}
            <div className="absolute right-0.5 top-0 flex items-center gap-1 opacity-0 group-hover/folder:opacity-100 focus-within:opacity-100 transition-opacity">
              <button
                type="button"
                data-no-folder-drag="true"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingTitle(true);
                }}
                title="重命名文件夹"
                className="silksong-action-btn w-5 h-5 rounded-md flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
              >
                <Pencil className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                data-no-folder-drag="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleAccent(folder.id);
                }}
                title="切换丝环菱核色（大黄蜂绯红 / 圣巢香槟金）"
                className="silksong-action-btn w-5 h-5 rounded-md flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
              >
                <Sparkles className="w-3 h-3" style={{ color: 'var(--silk-core)' }} />
              </button>
              <button
                type="button"
                data-no-folder-drag="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteFolder(folder.id);
                }}
                title="解散文件夹（内部 Link 保留回归桌面）"
                className="silksong-action-btn w-5 h-5 rounded-md flex items-center justify-center cursor-pointer transition-transform hover:scale-110 hover:!text-rose-500"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* 内部平铺网格（预留顶部抬升净空防止第 1 行悬停骨爪被 overflow-y-auto 裁尖） */}
          <SortableContext items={itemIds} strategy={rectSortingStrategy}>
            <div
              className={`silksong-inner-grid relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden ktab-scroll grid gap-x-1.5 gap-y-1.5 justify-items-center content-start pb-1.5 ${
                isSingleRow ? 'pt-2' : 'pt-3.5'
              }`}
              style={{
                gridTemplateColumns: `repeat(${activeCols}, minmax(0, 1fr))`,
              }}
            >
              {items.map((item) => (
                <ShortcutCard
                  key={item.id}
                  item={item}
                  compact
                  vividHover={vividHover}
                  wallpaperTone={wallpaperTone}
                  isAnyDragging={isAnyDragging}
                  onEdit={onEditItem}
                  onLaunch={onLaunchItem}
                  onTileContextMenu={onTileContextMenu}
                />
              ))}

              {Array.from({ length: emptyCount }).map((_, idx) => (
                <div key={`slot-${idx}`} className="flex flex-col items-center">
                  <button
                    type="button"
                    data-no-folder-drag="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickAddNode(folder.id);
                    }}
                    title="拖入 Link 至此文件夹，或点击添加 Link"
                    className="silksong-empty-slot w-[50px] h-[50px] flex items-center justify-center cursor-pointer"
                  >
                    <span className="silksong-slot-pip" />
                  </button>
                  <span className="mt-1 text-[11px] opacity-0 select-none leading-tight">-</span>
                </div>
              ))}
            </div>
          </SortableContext>

          {/* 右下角净空区隐形融合缩放手柄（常态 opacity 0 零重影，移入内拱 24×24px 热区点亮） */}
          <button
            type="button"
            data-no-folder-drag="true"
            onPointerDown={handleResizePointerDown}
            aria-label={`拖拉调整文件夹尺寸（${MIN_FOLDER_COLS}~${MAX_FOLDER_COLS} 列 × ${MIN_FOLDER_ROWS}~${MAX_FOLDER_ROWS} 行）`}
            title={`按住拖拉改变文件夹尺寸（${MIN_FOLDER_COLS}~${MAX_FOLDER_COLS} 列 × ${MIN_FOLDER_ROWS}~${MAX_FOLDER_ROWS} 行）`}
            className="silksong-resize-spur absolute right-[11px] bottom-[11px] z-30 w-6 h-6 flex items-center justify-center cursor-nwse-resize"
          >
            <svg
              className="w-3.5 h-3.5 pointer-events-none"
              viewBox="0 0 16 16"
              aria-hidden="true"
            >
              <path
                fill="currentColor"
                d="M 13.8 4.2 C 13.6 8.4, 11.2 11.6, 6.2 13.4 C 9.8 11.0, 12.0 8.2, 13.8 4.2 Z M 11.2 2.6 C 10.6 6.2, 8.6 8.8, 4.2 10.6 C 7.2 8.4, 9.4 5.8, 11.2 2.6 Z"
              />
            </svg>
          </button>
        </div>
      </section>
    </div>
  );
};

export const SilkFolderFrame = React.memo(SilkFolderFrameInner);
SilkFolderFrame.displayName = 'SilkFolderFrame';
