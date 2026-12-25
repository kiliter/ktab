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
  const cssWithoutEnvHalo = css.replace(
    /\.env-hud-blur-s[1-4]\s*\{[^}]*\}/g,
    ""
  );
  assert.equal(
    /backdrop-filter\s*:/i.test(cssWithoutEnvHalo),
    false,
    "Zero idle/card/modal backdrop-filter blur passes in index.css (only on-demand stationary .env-hud-blur-s1..s4 siblings are allowed)"
  );
  assert.match(
    css,
    /\.env-hud-blur-s4[\s\S]*?backdrop-filter:\s*blur\(28px\)/,
    "EnvHudPopover must render deep 28px progressive .env-hud-blur-s4 sibling plateau behind Silksong crown & pedestal"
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

test("CalendarWidget locks identical width across expanded and collapsed states with smooth accordion and zero-jitter rAF 3D tilt", () => {
  const cal = readWebFile("components/CalendarWidget.tsx");
  assert.equal(
    /expanded\s*\?\s*['"][^'"]*w-\[/.test(cal),
    false,
    "CalendarWidget must NOT switch width between expanded and collapsed states"
  );
  assert.match(cal, /w-\[224px\]/);
  assert.match(cal, /grid-rows-\[1fr\]/);
  assert.match(cal, /grid-rows-\[0fr\]/);
  assert.match(cal, /calendar-hit-zone/, "CalendarWidget must use stationary outer .calendar-hit-zone for pointer events");
  assert.match(cal, /hitZoneRef\.current\?\.getBoundingClientRect\(\)/, "CalendarWidget must cache stationary hitZoneRef rect");
  assert.match(cal, /perspective\(780px\)\s*rotateX\(/, "CalendarWidget must drive 120fps rAF 3D hover tilt");
  assert.match(cal, /el\.dataset\.tracking\s*=\s*'true'/, "CalendarWidget must pause CSS transform transition during live rAF tracking");
  assert.match(cal, /tile-hover-sheen/, "CalendarWidget must sweep diagonal champagne-gold sheen on hover");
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

test("BottomDock & EnvHudPopover guard: right-click pin-to-dock, Gaussian magnification FX, and restored EnvHudPopover 3D tilt + sheen", () => {
  const dock = readWebFile("components/BottomDock.tsx");
  assert.match(dock, /Math\.exp\(-\(dx \* dx\)/, "BottomDock must use pure-GPU Gaussian fisheye magnification");
  assert.match(dock, /emitGoldStarburst/, "BottomDock must trigger 2x Retina gold particle bursts on pin & launch");
  assert.match(dock, /lastHandledSeqRef/, "BottomDock must deduplicate pinnedSignal.seq so arrival burst fires only once");
  assert.match(dock, /EnvHudPopover/, "BottomDock must support upward multi-env HUD popover");

  const timeoutHook = readWebFile("hooks/useTimeoutRef.ts");
  assert.match(timeoutHook, /useMemo\(/, "useTimeoutRef must return a referentially stable useMemo object");

  const menu = readWebFile("components/ContextMenu.tsx");
  assert.match(menu, /固定到底部 Dock 栏/);
  assert.match(menu, /从底部 Dock 栏移除/);

  const envHud = readWebFile("components/EnvHudPopover.tsx");
  assert.match(envHud, /perspective\(720px\)\s*rotateX\(/, "EnvHudPopover must restore node-like rAF 3D hover tilt");
  assert.match(envHud, /el\.dataset\.tracking\s*=\s*'true'/, "EnvHudPopover must pause CSS transform transition during live rAF tracking");
  assert.match(envHud, /dockRef\.current\?\.getBoundingClientRect\(\)/, "EnvHudPopover must cache stationary outer dockRef rect to prevent edge oscillation");
  assert.equal(/surfaceRef\.current\?\.getBoundingClientRect\(\)/.test(envHud), false, "EnvHudPopover must NOT measure moving surfaceRef rect");
  assert.match(envHud, /EnvSilksongCrownSvg/, "EnvHudPopover must mount top Silksong Hornet mask baroque crown");
  assert.match(envHud, /EnvSilksongPedestalSvg/, "EnvHudPopover must mount bottom Silksong Scarab seal acanthus pedestal");
  assert.match(envHud, /translate\(244,\s*0\)\s*scale\(-1,\s*1\)/, "EnvSilksongCrownSvg must mirror right baroque vine symmetrically");
  assert.match(envHud, /translate\(228,\s*0\)\s*scale\(-1,\s*1\)/, "EnvSilksongPedestalSvg must mirror right acanthus wing symmetrically");
  assert.match(envHud, /#FFFDF5[\s\S]*?#EAD3A2[\s\S]*?#C8A86C/i, "Dark wallpaper Silksong HUD emblems must use 3-stop moonlight ivory champagne gradient");
  assert.match(envHud, /#63461A[\s\S]*?#85622C[\s\S]*?#A47E43/i, "Light wallpaper Silksong HUD emblems must use smooth pure-vector burnished antique bronze gradient without thick white stroke jaggies");
  assert.equal(/drop-shadow\s*\(/i.test(envHud), false, "EnvHudPopover Silksong SVGs must keep 0 filter: drop-shadow");
  assert.match(envHud, /tetherLen\s*\+\s*1[4-8]/, "EnvHudPopover invisible hover bridge must cover tetherLen + clearance gap");
  assert.match(envHud, /env-tether-beam[^"]*z-10/, "EnvHudPopover tether must sit at z-10 strictly behind z-30 .env-hud-enter so it never overlaps Hornet's mask crown");
  assert.match(envHud, /env-hud-enter\s+relative\s+z-30/, "EnvHudPopover surface wrapper must animate entrance separately at z-30 so .env-hud-dock stays opacity:1 from t=0ms for zero-delay backdrop-filter");
  assert.match(envHud, /tile-hover-sheen/, "EnvHudPopover must sweep diagonal champagne-gold foil sheen on hover");
  assert.match(envHud, /env-tether-pulse-up/, "EnvHudPopover must render full-length flowing gold tether line");
  assert.match(envHud, /env-hud-clip/, "EnvHudPopover must keep inner clip separate so 4-edge flowing gold rim is unclipped");

  const shortcutCard = readWebFile("components/ShortcutCard.tsx");
  assert.match(shortcutCard, /const\s+gap\s*=\s*3[0-8]\b/, "ShortcutCard must reserve >=30px unobstructed gap above Silksong Hornet crown");
  assert.match(shortcutCard, /crownClearance\s*=\s*18\b/, "ShortcutCard must reserve 18px viewport clearance for Silksong crown/pedestal");

  const css = readWebFile("index.css");
  assert.match(css, /\.env-hud-surface::after[\s\S]*?conic-gradient\([\s\S]*?var\(--prism-angle\)/, "EnvHudPopover must animate 4-edge hot-stamped champagne-gold flowing border");
  assert.equal(/\.env-hud-surface:hover\b/.test(css), false, "index.css must NOT bind :hover directly on moving .env-hud-surface (causes edge jitter)");
  assert.match(css, /\.env-hud-dock:hover\s+\.env-hud-surface/, "index.css must drive EnvHudPopover hover strictly from stationary .env-hud-dock:hover");
  assert.equal(/\.glass-crystal:hover\b/.test(css), false, "index.css must drive CalendarWidget hover strictly from stationary .calendar-hit-zone:hover");
  assert.match(css, /\.calendar-hit-zone:hover\s+\.calendar-surface/, "index.css must highlight .calendar-surface via stationary .calendar-hit-zone:hover");

  const topDock = readWebFile("components/TopDock.tsx");
  assert.match(topDock, /role="tab"[\s\S]*?onClick=\{\(\) => onSelectGroup\(g\.id\)\}/, "TopDock group capsule outer container must bind full-pill click & double-click");
});

test("Online OTA Update & Static Asset Cache Refresh Banner guard: zero backdrop-filter, zero idle animations, and SW /version.json bypass", () => {
  const banner = readWebFile("components/AssetUpdateBanner.tsx");
  assert.match(banner, /立即刷新/, "AssetUpdateBanner must expose an explicit refresh button");
  assert.equal(/backdrop-blur/.test(banner), false, "AssetUpdateBanner must not introduce backdrop-filter");
  assert.equal(/animate-ping|animate-pulse/.test(banner), false, "AssetUpdateBanner must not run infinite ping/pulse animations");

  const topDock = readWebFile("components/TopDock.tsx");
  assert.equal(
    /hasSystemUpdate[\s\S]{0,160}animate-(?:ping|pulse)/.test(topDock),
    false,
    "TopDock update notification dot must stay static with 0 idle infinite CSS animations"
  );

  const updateTab = readWebFile("components/settings/UpdateTab.tsx");
  assert.match(updateTab, /GITHUB_PROXY/, "UpdateTab must allow configuring GITHUB_PROXY");
  assert.match(updateTab, /onRequestConfirm/, "UpdateTab online upgrade/rollback must confirm via ConfirmDialog");
  assert.equal(/window\.confirm/.test(updateTab), false, "UpdateTab must never call native window.confirm");
  assert.equal(/backdrop-blur/.test(updateTab), false, "UpdateTab must keep zero backdrop-filter for 120fps modal scroll");

  const hook = readWebFile("hooks/useStaticAssetUpdatePrompt.ts");
  assert.match(hook, /vite:preloadError/, "Static asset prompt must intercept Vite lazy chunk skew errors");
  assert.match(hook, /BroadcastChannel/, "Static asset prompt must notify sibling open tabs after OTA update");

  const sw = fs.readFileSync(path.resolve(__dirname, "../public/sw.js"), "utf8");
  assert.match(sw, /\/version\.json/, "Service Worker must bypass caching for live /version.json probes");
  assert.match(sw, /\/ktab-extension\.zip/, "Service Worker must bypass /ktab-extension.zip binary downloads");
  assert.match(sw, /PURGE_CACHES/, "Service Worker must support PURGE_CACHES message");
});

test("Self-hosted Extension ZIP download & ExtensionGuideModal guard: pinned header/footer, zero GitHub dependency, and valid PKZIP CRC32 archive", async () => {
  const guide = readWebFile("components/ExtensionGuideModal.tsx");
  assert.match(guide, /header=\{/, "ExtensionGuideModal must pin header in ModalShell");
  assert.match(guide, /footer=\{/, "ExtensionGuideModal must pin footer in ModalShell");
  assert.equal(
    /panelClassName="[^"]*overflow-y-auto/.test(guide),
    false,
    "ExtensionGuideModal outer panel must NOT use overflow-y-auto"
  );
  assert.equal(/backdrop-blur/.test(guide), false, "ExtensionGuideModal must keep zero backdrop-filter");
  assert.match(guide, /href="\/ktab-extension\.zip"/, "Extension download must point to same-origin /ktab-extension.zip");
  assert.equal(
    /https?:\/\/github\.com/i.test(guide),
    false,
    "Extension download modal must NEVER depend on github.com URLs"
  );
  assert.match(guide, /chrome:\/\/extensions\//, "Must provide one-click copy for chrome://extensions/");
  assert.match(guide, /edge:\/\/extensions\//, "Must provide one-click copy for edge://extensions/");

  const topDock = readWebFile("components/TopDock.tsx");
  assert.match(topDock, /showExtensionEntry/, "TopDock must render extension guide button on normal web pages");

  const { crc32Buffer, createZipFromDirectory } = await import(
    "../../../scripts/pack-extension-zip.mjs"
  );
  // IEEE 802.3 CRC-32 standard vector: "123456789" -> 0xCBF43926
  assert.equal(crc32Buffer(Buffer.from("123456789", "ascii")), 0xcbf43926);

  const extSrcDir = path.resolve(__dirname, "../../extension/public");
  const { zipBuffer, files } = createZipFromDirectory(extSrcDir);
  assert.equal(zipBuffer.readUInt32LE(0), 0x04034b50, "Must start with PKZIP Local File Header signature");
  assert.equal(
    zipBuffer.readUInt32LE(zipBuffer.length - 22),
    0x06054b50,
    "Must end with PKZIP End of Central Directory signature"
  );
  assert.ok(files.includes("manifest.json"), "ZIP root must directly contain manifest.json");
  assert.ok(files.includes("newtab.html"), "ZIP root must contain newtab.html");
  assert.ok(files.includes("icons/icon-128.png"), "ZIP must preserve nested icons/ directory");

  const popupHtml = fs.readFileSync(path.join(extSrcDir, "popup.html"), "utf8");
  assert.equal(
    popupHtml.includes("env-tone-select"),
    false,
    "Extension popup.html must NOT render redundant manual env-tone color dropdown"
  );

  // PIT-35 guard: extension host Passkey popup keeps window.opener (no noopener) and zero backdrop-filter
  const popupBridge = readWebFile("auth/passkeyPopupBridge.ts");
  assert.equal(
    /popup=yes[^`'"]*noopener/i.test(popupBridge),
    false,
    "Passkey popup features must NOT set noopener (requires same-origin window.opener.postMessage across partitioned storage)"
  );
  const popupWin = readWebFile("components/auth/PasskeyPopupWindow.tsx");
  assert.equal(/backdrop-blur/.test(popupWin), false, "PasskeyPopupWindow must keep zero backdrop-filter");
  assert.match(popupWin, /relative[\s\S]{0,60}glass-popover\s+hud-corners/, "PasskeyPopupWindow static card must explicitly include relative for .hud-corners");
});

test("Silksong iridescent resizable folder & spindle-faceted .hud-corners guard: zero backdrop-filter, zero idle animation, drag-in/out & ConfirmDialog delete", () => {
  const css = readWebFile("index.css");
  assert.match(css, /\.hud-corners[\s\S]*?data:image\/svg\+xml/, ".hud-corners must use micro-engraved spindle-faceted SVG arcs instead of stiff 90-degree straight brackets");
  assert.match(css, /\.silksong-frame[\s\S]*?--silk-irid-1:/, ".silksong-frame must define high-contrast iridescent fluid tokens for light & dark wallpapers");
  assert.match(css, /\.silksong-frame[\s\S]*?--silk-bone-hi:\s*#be9b5e/i, "Light wallpaper Silksong frame must use 18K brushed champagne-bronze 3-stop gradient tokens");
  assert.match(css, /\[data-wp-tone="dark"\]\s*\.silksong-frame[\s\S]*?--silk-bone:\s*#e5cfa3/i, "Dark wallpaper Silksong frame must use warm moonlight-ivory champagne tokens");
  assert.equal(/#261e17|%23261e17|#2e241b/i.test(css), false, "Light wallpaper Silksong CSS must never use jarring dark ink #261e17/#2e241b");
  assert.match(css, /@keyframes\s+silk-fluid-flow/, ".silksong-frame must animate iridescent fluid border only on hover/drop/resize");

  const folderComp = readWebFile("components/SilkFolderFrame.tsx");
  assert.match(folderComp, /var\(--silk-bone-hi\)/, "SilkFolderFrame SVGs must render 3-stop champagne/ivory relief linearGradients");
  assert.match(folderComp, /var\(--silk-bone-lo\)/, "SilkFolderFrame SVGs must anchor 0px bone needle tips with --silk-bone-lo");
  assert.match(folderComp, /useSortable/, "SilkFolderFrame must register a @dnd-kit sortable item so folders drag like normal tiles");
  assert.match(folderComp, /useDroppable/, "SilkFolderFrame must register a @dnd-kit droppable target for drag-in");
  assert.match(folderComp, /DragOverlayFolder/, "SilkFolderFrame must export DragOverlayFolder for silky folder drag overlay");
  assert.match(folderComp, /perspective\(860px\)\s*rotateX\(/, "SilkFolderFrame must provide rAF 3D hover tilt matching Link and EnvHudPopover");
  assert.match(folderComp, /tile-hover-sheen/, "SilkFolderFrame must sweep diagonal champagne-gold sheen on hover");
  assert.match(folderComp, /ResizeObserver/, "SilkFolderFrame must dynamically redraw 1:1 SVG paths via ResizeObserver");
  assert.match(folderComp, /handleResizePointerDown/, "SilkFolderFrame must support pointer drag-resize for dynamic cols x rows");
  assert.equal(/backdrop-blur/.test(folderComp), false, "SilkFolderFrame must keep zero backdrop-filter");

  const folderActions = readWebFile("hooks/actions/useFolderActions.ts");
  assert.match(folderActions, /setConfirmDialog/, "Deleting a Silksong folder must confirm via ConfirmDialog");
  assert.equal(/window\.confirm/.test(folderActions), false, "useFolderActions must never use native window.confirm");

  const app = readWebFile("App.tsx");
  assert.match(app, /SilkFolderFrame/, "App.tsx must render SilkFolderFrame for active group folders");
  assert.match(app, /resolveFreeGridLayout/, "App.tsx must place Links and folders via free-grid coordinates without forced auto-reflow");
  assert.match(app, /computeFreeGridDropUpdate/, "App.tsx must support free-position drag drop onto arbitrary empty slots");
  assert.match(app, /DragOverlayFolder/, "App.tsx must render DragOverlayFolder in DragOverlay when dragging a folder");
  assert.match(app, /WORKSPACE_ROOT_DROPPABLE_ID/, "App.tsx must support dragging items out of a folder back to desktop");
  assert.match(
    app,
    /<DragOverlay[\s\S]*pointerEvents:\s*'none'/,
    "DragOverlay portaled to document.body must keep pointerEvents: 'none' so wheel scrolling reaches scroll containers during drag"
  );
  assert.match(
    app,
    /window\.addEventListener\('wheel',\s*handleDragWheel,\s*\{\s*passive:\s*false\s*\}\)/,
    "App.tsx must support wheel scrolling during active drag and sync drop target"
  );
  assert.match(
    css,
    /\.ktab-scroll[\s\S]*?overflow-anchor:\s*none/,
    ".ktab-scroll must set overflow-anchor: none so Chrome Scroll Anchoring never shifts scrollTop when dragging items upward"
  );
  assert.match(
    app,
    /autoScroll=\{false\}/,
    "DndContext must disable background autoScroll in favor of explicit drag-time wheel scrolling so mid-canvas upward moves never auto-scroll"
  );
  assert.match(
    app,
    /dragMinRows/,
    "Free grid drag row count must be monotonic during drag and preserved on drop so moving upward never shrinks scrollHeight"
  );
  assert.equal(
    /\{activeRows\}×\{activeCols\}/.test(folderComp),
    false,
    "SilkFolderFrame must not display redundant rows×cols size pill in folder header"
  );

  const menu = readWebFile("components/ContextMenu.tsx");
  assert.match(menu, /新建文件夹/);
  assert.match(menu, /移出文件夹回到桌面/);
  assert.match(menu, /放入文件夹/);

  const createModal = readWebFile("components/CreateFolderModal.tsx");
  assert.match(createModal, /ModalShell/, "CreateFolderModal must use ModalShell with pinned header/footer");
  assert.match(createModal, /header=\{/);
  assert.match(createModal, /footer=\{/);
  assert.match(createModal, /1×4/);
  assert.match(createModal, /2×4/);
  assert.match(createModal, /3×4/);
  assert.match(createModal, /setDragAnchor/, "CreateFolderModal must support interactive grid drag-selection");
  assert.equal(/backdrop-blur/.test(createModal), false, "CreateFolderModal must keep zero backdrop-filter");
});

test("Agent Token UI & Server Brand Catalog parity guard: ConfirmDialog revocation, zero backdrop-filter, and 100% brand icon parity", async () => {
  const accountTab = readWebFile("components/settings/AccountTab.tsx");
  assert.match(
    accountTab,
    /flex-1 min-h-0 flex flex-col overflow-hidden[\s\S]*?shrink-0[\s\S]*?flex-1 min-h-0 overflow-y-auto/,
    "AccountTab top account summary card must stay pinned (shrink-0) above the independent scrollable body"
  );

  const section = readWebFile("components/settings/account/AgentTokenSection.tsx");
  assert.match(section, /onRequestConfirm/, "Revoking an Agent Token must require ConfirmDialog");
  assert.equal(/window\.confirm/.test(section), false, "AgentTokenSection must never call window.confirm");
  assert.equal(/backdrop-blur/.test(section), false, "AgentTokenSection must maintain zero backdrop-filter");
  assert.equal(/animate-ping|animate-pulse/.test(section), false, "AgentTokenSection must maintain zero infinite animations");
  assert.match(section, /useTimeoutRef/, "AgentTokenSection must use leak-free useTimeoutRef");

  const webCatalog = await import("../src/data/brandIcons.ts");
  const { loadGojaHook } = await import("../../server/tests/pbHarness.mjs");
  const serverCatalog = loadGojaHook("ktab_brand_catalog.js");

  assert.equal(
    serverCatalog.BRAND_ICONS.length,
    webCatalog.BRAND_ICONS.length,
    "Server ktab_brand_catalog.js must stay 100% in sync with web brandIcons.ts"
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(serverCatalog.BRAND_ICONS)),
    JSON.parse(JSON.stringify(webCatalog.BRAND_ICONS))
  );

  const probeInputs = [
    "https://chatgpt.com",
    "https://www.baidu.com",
    "https://www.npmjs.com",
    "http://192.168.1.10:8123",
    "https://192.168.1.10:8006",
    "http://192.168.1.10:8080",
    "https://claude.ai Claude AI",
    "https://internal-unknown-system.corp.example",
  ];
  for (const input of probeInputs) {
    const webHit = webCatalog.matchBrandIcon(input)?.slug ?? null;
    const srvHit = serverCatalog.matchBrandIcon(input)?.slug ?? null;
    assert.equal(srvHit, webHit, `Brand matcher mismatch on input: ${input}`);
  }
});

test("Audit round guards: AppearanceTab partial slider reset, FreeGridGuideLayer memo isolation, BookmarkIcon onError fallback, and Action hook useMemo", () => {
  // PIT-41 guard: AppearanceTab material slider reset must spread ...config instead of wiping folders/gridPositions/dockBookmarkIds
  const appearanceTab = readWebFile("components/settings/AppearanceTab.tsx");
  assert.equal(
    /onChangeConfig\(\s*DEFAULT_APPEARANCE\s*\)/.test(appearanceTab),
    false,
    "AppearanceTab must NEVER call onChangeConfig(DEFAULT_APPEARANCE) directly (wipes folders, gridPositions, and dock)"
  );
  assert.match(
    appearanceTab,
    /onChangeConfig\(\{\s*\.\.\.config,[\s\S]*?wallpaperBlur:\s*DEFAULT_APPEARANCE\.wallpaperBlur/,
    "AppearanceTab slider reset must preserve existing config fields via ...config"
  );

  // FreeGridGuideLayer must be React.memo-wrapped without freeDropTarget prop dependency
  const app = readWebFile("App.tsx");
  assert.match(
    app,
    /const\s+FreeGridGuideLayer[\s\S]{0,160}React\.memo\(/,
    "FreeGridGuideLayer must be wrapped in React.memo to skip per-frame drag slot VDOM diffing"
  );
  assert.match(
    app,
    /<FreeGridGuideLayer\s+rows=\{visibleGridRowCount\}\s+cols=\{effectiveGridCols\}\s+compact=\{appearance\.compactCard\}\s*\/>/,
    "FreeGridGuideLayer invocation must not pass freeDropTarget"
  );

  // BookmarkIcon uploaded <img> must fall back cleanly on decode/load error
  const bookmarkIcon = readWebFile("components/BookmarkIcon.tsx");
  assert.match(
    bookmarkIcon,
    /onError=\{\(\)\s*=>\s*setFailedSrc\(iconValue\)\}/,
    "BookmarkIcon uploaded image must recover to L4 letter badge on error"
  );

  // All 4 workspace action sub-hooks must wrap their returned object in useMemo (PIT-31 guard)
  for (const hookRel of [
    "hooks/actions/useBookmarkActions.ts",
    "hooks/actions/useFolderActions.ts",
    "hooks/actions/useGroupWallpaperActions.ts",
    "hooks/actions/useBackupActions.ts",
  ]) {
    const hookSrc = readWebFile(hookRel);
    assert.match(hookSrc, /return\s+useMemo\(/, `${hookRel} must return a referentially stable useMemo object`);
  }
});
