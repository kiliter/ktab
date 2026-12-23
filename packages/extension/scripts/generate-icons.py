#!/usr/bin/env python3
"""Generate crisp light-mode ktab PNG icons (16, 32, 48, 128) matching KtabLogo.tsx."""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "icons"
SIZES = [16, 32, 48, 128]


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def lerp_rgb(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        int(round(lerp(c1[0], c2[0], t))),
        int(round(lerp(c1[1], c2[1], t))),
        int(round(lerp(c1[2], c2[2], t))),
    )


def sample_cubic(
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    p3: tuple[float, float],
    steps: int = 24,
) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for i in range(1, steps + 1):
        t = i / steps
        mt = 1.0 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def build_background(dim: int, radius: float) -> Image.Image:
    """Create the crystal-white to warm-amber-tinted rounded square housing."""
    bg = Image.new("RGBA", (dim, dim), (0, 0, 0, 0))
    px = bg.load()
    assert px is not None

    c_start = (255, 255, 255)
    c_mid = (255, 253, 248)
    c_end = (255, 241, 222)  # #FFEDD5 blended at ~75% over white

    for y in range(dim):
        yn = y / max(1, dim - 1)
        for x in range(dim):
            xn = x / max(1, dim - 1)
            t = 0.5 * (xn + yn)
            if t < 0.5:
                r, g, b = lerp_rgb(c_start, c_mid, t * 2.0)
            else:
                r, g, b = lerp_rgb(c_mid, c_end, (t - 0.5) * 2.0)

            # Subtle optical sheen: warm amber tint in lower-right corner
            if t > 0.52:
                sheen_t = (t - 0.52) / 0.48
                alpha = 0.16 * sheen_t
                r = int(round(r * (1.0 - alpha) + 251 * alpha))
                g = int(round(g * (1.0 - alpha) + 191 * alpha))
                b = int(round(b * (1.0 - alpha) + 36 * alpha))
            px[x, y] = (r, g, b, 255)

    mask = Image.new("L", (dim, dim), 0)
    mdraw = ImageDraw.Draw(mask)
    inset = max(2, int(round(dim * 0.025)))
    mdraw.rounded_rectangle(
        [inset, inset, dim - 1 - inset, dim - 1 - inset],
        radius=radius,
        fill=255,
    )
    bg.putalpha(mask)

    # Crisp subtle border ring (slate-900/14) + inner top highlight
    ring = Image.new("RGBA", (dim, dim), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(ring)
    stroke = max(4, int(round(dim * 0.022)))
    rdraw.rounded_rectangle(
        [inset, inset, dim - 1 - inset, dim - 1 - inset],
        radius=radius,
        outline=(15, 23, 42, 36),
        width=stroke,
    )
    bg = Image.alpha_composite(bg, ring)
    return bg


def render_icon(target_size: int) -> Image.Image:
    # Supersample high enough for razor-sharp anti-aliasing
    scale = 16 if target_size <= 32 else 8
    dim = target_size * scale
    radius = dim * 0.24

    img = build_background(dim, radius)

    # Slightly larger emblem on tiny 16px/32px toolbar icons for crisp legibility
    emblem_ratio = 0.68 if target_size <= 32 else 0.62
    emblem_px = dim * emblem_ratio
    offset = (dim - emblem_px) / 2.0

    def pt(vx: float, vy: float) -> tuple[float, float]:
        return (offset + (vx / 24.0) * emblem_px, offset + (vy / 24.0) * emblem_px)

    draw = ImageDraw.Draw(img)

    # 1. Left vertical precision tab rail: x=4, y=3.5, w=4.2, h=17, rx=1.4
    x0, y0 = pt(4.0, 3.5)
    x1, y1 = pt(8.2, 20.5)
    rx = (1.4 / 24.0) * emblem_px
    draw.rounded_rectangle([x0, y0, x1, y1], radius=rx, fill=(15, 23, 42, 255))

    # 2. Upper diagonal folded tab blade (#334155)
    # M10.2 11.4 L17.2 3.8 C17.6 3.35 18.2 3.3 18.7 3.65 L20.1 4.65 C20.6 5.0 20.65 5.7 20.2 6.18 L13.7 13.1 L10.2 11.4 Z
    upper_pts_svg: list[tuple[float, float]] = [(10.2, 11.4), (17.2, 3.8)]
    upper_pts_svg.extend(sample_cubic((17.2, 3.8), (17.6, 3.35), (18.2, 3.3), (18.7, 3.65)))
    upper_pts_svg.append((20.1, 4.65))
    upper_pts_svg.extend(sample_cubic((20.1, 4.65), (20.6, 5.0), (20.65, 5.7), (20.2, 6.18)))
    upper_pts_svg.extend([(13.7, 13.1), (10.2, 11.4)])
    draw.polygon([pt(x, y) for x, y in upper_pts_svg], fill=(51, 65, 85, 255))

    # 3. Lower kinetic amber precision shard (#F59E0B -> #EA580C gradient along (11,10)->(21,21))
    # M11.6 12.1 L15.1 10.6 L20.3 18.2 C20.65 18.75 20.48 19.5 19.9 19.82 L18.1 20.75 C17.55 21.05 16.86 20.85 16.52 20.32 L11.6 12.1 Z
    lower_pts_svg: list[tuple[float, float]] = [(11.6, 12.1), (15.1, 10.6), (20.3, 18.2)]
    lower_pts_svg.extend(sample_cubic((20.3, 18.2), (20.65, 18.75), (20.48, 19.5), (19.9, 19.82)))
    lower_pts_svg.append((18.1, 20.75))
    lower_pts_svg.extend(sample_cubic((18.1, 20.75), (17.55, 21.05), (16.86, 20.85), (16.52, 20.32)))
    lower_pts_svg.append((11.6, 12.1))

    shard_mask = Image.new("L", (dim, dim), 0)
    ImageDraw.Draw(shard_mask).polygon([pt(x, y) for x, y in lower_pts_svg], fill=255)

    grad_img = Image.new("RGBA", (dim, dim), (0, 0, 0, 0))
    gpx = grad_img.load()
    assert gpx is not None
    gx0, gy0 = pt(11.0, 10.0)
    gx1, gy1 = pt(21.0, 21.0)
    dx = gx1 - gx0
    dy = gy1 - gy0
    denom = dx * dx + dy * dy

    bbox = shard_mask.getbbox()
    if bbox:
        amber_start = (245, 158, 11)   # #F59E0B
        amber_end = (234, 88, 12)      # #EA580C
        for y in range(bbox[1], bbox[3]):
            for x in range(bbox[0], bbox[2]):
                t = ((x - gx0) * dx + (y - gy0) * dy) / denom
                r, g, b = lerp_rgb(amber_start, amber_end, t)
                gpx[x, y] = (r, g, b, 255)
    grad_img.putalpha(shard_mask)
    img = Image.alpha_composite(img, grad_img)

    return img.resize((target_size, target_size), Image.Resampling.LANCZOS)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        out_path = OUT_DIR / f"icon-{size}.png"
        render_icon(size).save(out_path, format="PNG", optimize=True)
        print(f"Generated {out_path} ({size}x{size})")


if __name__ == "__main__":
    main()
