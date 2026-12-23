import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_SRC = path.resolve(__dirname, "../src");

function readWebFile(relPath) {
  return fs.readFileSync(path.join(WEB_SRC, relPath), "utf8");
}

test("PIT-23 guard: GoldParticleCanvas locks Retina 2x DPR + CSS logical size and pauses when hidden", () => {
  const src = readWebFile("components/GoldParticleCanvas.tsx");
  assert.match(src, /canvas\.style\.width\s*=/, "Must set canvas.style.width in logical px");
  assert.match(src, /canvas\.style\.height\s*=/, "Must set canvas.style.height in logical px");
  assert.match(src, /ctx\.setTransform\(dpr,\s*0,\s*0,\s*dpr/, "Must render crisp HiDPI Retina vectors");
  assert.match(src, /w-screen\s+h-screen/, "Canvas element must declare w-screen h-screen");
  assert.match(src, /z-\[160\]/, "Interactive cursor canvas must stay above cards and top dock");
  assert.match(src, /pointer-events-none/, "Canvas must never intercept pointer events");
  assert.match(src, /visibilitychange/, "Particle canvas must pause in background tabs");
});

test("Smoothness & hover-fx guard: zero icon animations & zero backdrop-filter while keeping hover lattice flow and particle canvas", () => {
  const modalShell = readWebFile("components/ui/ModalShell.tsx");
  assert.match(modalShell, /glass-modal/, "ModalShell must use zero-backdrop-filter .glass-modal for 120fps scroll");

  const css = readWebFile("index.css");
  assert.equal(
    /backdrop-filter\s*:/i.test(css),
    false,
    "Zero real-time backdrop-filter blur passes in index.css"
  );
  assert.equal(
    css.includes("live-icon"),
    false,
    "All .live-icon* icon animations must stay removed from index.css"
  );
  assert.match(css, /@keyframes\s+diamond-lattice-flow/, "Hover diamond lattice flow animation must be preserved");
  assert.match(css, /\.tile-hover-sheen/, "Card hover foil sheen must be preserved");

  const app = readWebFile("App.tsx");
  assert.equal(app.includes("ktab-scroll-mask"), false, "<main> must not apply mask-image over scrolling tiles");
  assert.match(app, /GoldParticleCanvas/, "App.tsx must mount GoldParticleCanvas for cursor trail & click bursts");

  // Verify every local SVG brand icon is 100% pure static with zero injected animation styles
  const iconsDir = path.resolve(__dirname, "../public/brand-icons");
  const svgFiles = fs.readdirSync(iconsDir).filter((f) => f.endsWith(".svg"));
  assert.ok(svgFiles.length >= 90, `Expected >= 90 SVG brand icons, got ${svgFiles.length}`);
  for (const file of svgFiles) {
    const svg = fs.readFileSync(path.join(iconsDir, file), "utf8");
    assert.equal(
      svg.includes("data-ktab-anim"),
      false,
      `SVG must remain 100% static without injected animation styles: ${file}`
    );
  }
});

test("PIT-21 guard: unlayered .glass-popover in index.css never overrides Tailwind fixed/absolute", () => {
  const css = readWebFile("index.css");
  const match = css.match(/\.glass-popover\s*\{([^}]*)\}/);
  assert.ok(match, ".glass-popover block must exist in index.css");
  assert.equal(
    /position\s*:/i.test(match[1]),
    false,
    ".glass-popover must NOT declare position: relative (breaks Tailwind v4 fixed/absolute)"
  );
});

test("BAN-18 & PIT-22 guard: scrollable modals pin header and footer buttons", () => {
  const modalShell = readWebFile("components/ui/ModalShell.tsx");
  assert.match(modalShell, /header\?:\s*React\.ReactNode/);
  assert.match(modalShell, /footer\?:\s*React\.ReactNode/);
  assert.match(modalShell, /flex flex-col overflow-hidden/);

  const shortcutModal = readWebFile("components/ShortcutModal.tsx");
  assert.equal(
    /panelClassName="[^"]*overflow-y-auto/.test(shortcutModal),
    false,
    "ShortcutModal outer panel must NOT use overflow-y-auto"
  );
  assert.match(shortcutModal, /header=\{/);
  assert.match(shortcutModal, /footer=\{/);
  const headerIdx = shortcutModal.indexOf("header={");
  const footerIdx = shortcutModal.indexOf("footer={");
  const catalogSearchIdx = shortcutModal.indexOf("setCatalogQuery(e.target.value)");
  assert.ok(
    catalogSearchIdx > headerIdx && catalogSearchIdx < footerIdx,
    "Catalog search bar & category pills must be pinned inside ModalShell header slot"
  );

  const quickCapture = readWebFile("components/QuickCaptureModal.tsx");
  assert.match(quickCapture, /header=\{/);
  assert.match(quickCapture, /footer=\{/);

  const settingsModal = readWebFile("components/SettingsModal.tsx");
  assert.match(settingsModal, /min-h-0/);
  assert.match(settingsModal, /shrink-0/);
});

test("CalendarWidget locks identical width across expanded and collapsed states with smooth accordion", () => {
  const cal = readWebFile("components/CalendarWidget.tsx");
  assert.equal(
    /expanded\s*\?\s*['"][^'"]*w-\[/.test(cal),
    false,
    "CalendarWidget must NOT switch width between expanded and collapsed states"
  );
  assert.match(cal, /w-\[224px\]/);
  assert.match(cal, /grid-rows-\[1fr\]/);
  assert.match(cal, /grid-rows-\[0fr\]/);
});

test("BAN-16 & BAN-17 guard: AuthPage uses minimalist progressive flow with zero self-register or 3-tab bar", () => {
  const auth = readWebFile("components/AuthPage.tsx");
  assert.equal(auth.includes("注册新账号"), false, "AuthPage must not expose public registration");
  assert.equal(auth.includes("TOTP 口令"), false, "AuthPage must not show standalone TOTP tab");
  assert.match(auth, /下一步/);
  assert.match(auth, /使用通行密钥器登录/);
});

test("Iron Rule #1 guard: Vite dev/preview port stays locked to 5178", () => {
  const viteCfg = fs.readFileSync(path.resolve(__dirname, "../vite.config.ts"), "utf8");
  assert.match(viteCfg, /port:\s*5178/);
  assert.equal(/port:\s*5173/.test(viteCfg), false);
});

test("Preset brand icon catalog: all 100+ entries map to existing local files and valid URLs", async () => {
  const mod = await import("../src/data/brandIcons.ts");
  const publicDir = path.resolve(__dirname, "../public");
  assert.ok(mod.BRAND_ICONS.length >= 100, `Expected >= 100 preset icons, got ${mod.BRAND_ICONS.length}`);

  const seenSlugs = new Set();
  for (const item of mod.BRAND_ICONS) {
    assert.equal(seenSlugs.has(item.slug), false, `Duplicate brand slug: ${item.slug}`);
    seenSlugs.add(item.slug);
    assert.match(item.defaultUrl, /^https?:\/\//, `Invalid defaultUrl for ${item.slug}: ${item.defaultUrl}`);
    const filePath = path.join(publicDir, item.src.replace(/^\/+/, ""));
    assert.equal(fs.existsSync(filePath), true, `Missing icon file on disk for ${item.slug}: ${filePath}`);
  }

  // Verify bilingual search & category filtering
  assert.ok(mod.searchBrandIcons("群晖", "nas").some((i) => i.slug === "synology"));
  assert.ok(mod.searchBrandIcons("b站", "social").some((i) => i.slug === "bilibili"));
  assert.ok(mod.searchBrandIcons("deepseek", "ai").some((i) => i.slug === "deepseek"));
});

test("ShortcutModal removes dead halo color picker & icon animations, and PrismSearchBar keeps clean engine toggle", () => {
  const modal = readWebFile("components/ShortcutModal.tsx");
  assert.equal(modal.includes("悬停底部光晕色"), false, "Removed dead halo color picker must not reappear");
  assert.equal(modal.includes("liveMode"), false, "ShortcutModal must not pass liveMode animation props");
  assert.match(modal, /精选应用库/);
  assert.match(modal, /handleQuickAddPreset/);

  const searchBar = readWebFile("components/PrismSearchBar.tsx");
  assert.equal(searchBar.includes("按 "), false, "Tab-switch hint must stay removed");
  assert.match(searchBar, /setShowEnginePicker\(\(v\) => !v\)/);
});
