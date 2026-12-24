import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getBrandIconBySlug,
  matchBrandIcon,
  searchBrandIcons,
} from '../src/data/brandIcons.ts';
import { buildQrSvgPath, encodeQrMatrix } from '../src/utils/qrCodeSvg.ts';
import { detectStaticAssetSkew } from '../src/utils/staticCacheRefresh.ts';
import {
  formatWebAuthnBrowserError,
  getWebAuthnDomainError,
  isBareIpHostname,
} from '../src/auth/passkeyDomain.ts';
import {
  PASSKEY_POPUP_CHANNEL,
  buildPasskeyPopupUrl,
  generatePopupNonce,
  isPasskeyPopupMessage,
  parsePasskeyPopupSearch,
} from '../src/auth/passkeyPopupBridge.ts';
import {
  computeFreeGridDropUpdate,
  findFirstFreeSlot,
  resolveFreeGridLayout,
} from '../src/utils/freeGrid.ts';

test('brandIcons O(1) slug lookup and boundary-safe domain/keyword matcher prevent false positives', () => {
  assert.equal(getBrandIconBySlug('github')?.name, 'GitHub');
  assert.equal(getBrandIconBySlug('nonexistent-slug'), undefined);

  // Domain & subdomain exact/suffix matching without short-keyword collisions
  assert.equal(matchBrandIcon('https://chatgpt.com/')?.slug, 'chatgpt');
  assert.equal(matchBrandIcon('https://www.baidu.com/')?.slug, 'baidu');
  assert.equal(matchBrandIcon('https://www.npmjs.com/package/vite')?.slug, 'npm');
  assert.equal(matchBrandIcon('https://dash.cloudflare.com')?.slug, 'cloudflare');

  // Generic port :8080 must NOT misclassify arbitrary LAN apps as CasaOS
  assert.equal(matchBrandIcon('http://192.168.1.5:8080/admin Internal ERP'), null);

  // Dedicated service port :8123 still matches Home Assistant
  assert.equal(matchBrandIcon('http://192.168.1.10:8123')?.slug, 'home-assistant');

  // Word-boundary & scored brand matching hits exact brand instead of generic category words ("Proxy", "AI")
  assert.equal(
    matchBrandIcon('http://192.168.1.20:81 NPM Reverse Proxy')?.slug,
    'nginx-proxy-manager'
  );
  assert.equal(
    matchBrandIcon('https://internal.corp/ Claude AI Assistant')?.slug,
    'claude'
  );
  assert.equal(
    matchBrandIcon('http://10.0.0.5 Home Assistant HA')?.slug,
    'home-assistant'
  );

  const results = searchBrandIcons('cloudflare', 'all');
  assert.ok(results.some((item) => item.slug === 'cloudflare'));
});

test('qrCodeSvg encodes RFC 6238 otpauth URIs into standard ISO/IEC 18004 QR matrices with finder patterns', () => {
  const otpauth =
    'otpauth://totp/ktab:admin%40ktab.local?secret=JBSWY3DPEHPK3PXP&issuer=ktab&algorithm=SHA1&digits=6&period=30';
  const qr = encodeQrMatrix(otpauth);
  assert.ok(qr);

  // Version 5..7 range for ~108 byte payload -> size = 17 + 4 * version, flat Uint8Array(size * size)
  assert.ok(qr.size >= 37 && qr.size <= 57);
  assert.equal(qr.modules.length, qr.size * qr.size);

  const at = (r: number, c: number) => qr.modules[r * qr.size + c];

  // Verify 7x7 top-left, top-right, and bottom-left finder outer corners and center dark modules
  for (const [r0, c0] of [
    [0, 0],
    [0, qr.size - 7],
    [qr.size - 7, 0],
  ]) {
    assert.equal(at(r0, c0), 1);
    assert.equal(at(r0, c0 + 6), 1);
    assert.equal(at(r0 + 6, c0), 1);
    assert.equal(at(r0 + 6, c0 + 6), 1);
    assert.equal(at(r0 + 1, c0 + 1), 0);
    assert.equal(at(r0 + 3, c0 + 3), 1);
  }

  const svg = buildQrSvgPath(otpauth);
  assert.ok(svg);
  assert.equal(svg.viewBoxSize, qr.size);
  assert.ok(svg.pathD.startsWith('M0 0h7v1h-7z'));
});

test('detectStaticAssetSkew catches cached version mismatch and same-version rebuilds with zero false positives on fresh boot', () => {
  // 1. Fresh boot where compiled bundle version & entryScript match live /version.json -> no skew, records baseline fingerprint
  const first = detectStaticAssetSkew({
    compiledVersion: '1.2.8',
    domEntryScript: '/assets/index-AAA111.js',
    baselineFingerprint: null,
    remoteMeta: {
      version: '1.2.8',
      entryScript: '/assets/index-AAA111.js',
      commit: '4397c97e',
      builtAt: '2026-12-24T16:00:00Z',
    },
  });
  assert.equal(first.hasSkew, false);
  assert.equal(first.reason, 'none');

  // 2. Subsequent visibility check with identical /version.json -> no skew
  const second = detectStaticAssetSkew('1.2.8', first.nextBaselineFingerprint, {
    version: '1.2.8',
    entryScript: '/assets/index-AAA111.js',
    commit: '4397c97e',
    builtAt: '2026-12-24T16:00:00Z',
  });
  assert.equal(second.hasSkew, false);

  // 3. Stale SW/browser bundle (1.2.8) when server /version.json is already 1.2.9 -> immediate skew
  const staleBundle = detectStaticAssetSkew('1.2.8', null, {
    version: 'v1.2.9',
    entryScript: '/assets/index-BBB222.js',
    commit: '99887766',
    builtAt: '2026-12-25T08:00:00Z',
  });
  assert.equal(staleBundle.hasSkew, true);
  assert.equal(staleBundle.remoteVersion, '1.2.9');

  // 4. Anti-infinite-loop latch: after user clicks "立即刷新" once for that exact remoteFingerprint, never re-pops for the same fingerprint!
  const afterRefreshLatch = detectStaticAssetSkew({
    compiledVersion: '1.2.8',
    domEntryScript: '/assets/index-AAA111.js',
    baselineFingerprint: null,
    alreadyRefreshedFingerprint: staleBundle.remoteFingerprint,
    remoteMeta: {
      version: 'v1.2.9',
      entryScript: '/assets/index-BBB222.js',
      commit: '99887766',
      builtAt: '2026-12-25T08:00:00Z',
    },
  });
  assert.equal(afterRefreshLatch.hasSkew, false);
  assert.equal(afterRefreshLatch.nextBaselineFingerprint, staleBundle.remoteFingerprint);

  // 5. Same version 1.2.8 rebuilt/hotfixed while tab stays open -> entry_hash_mismatch / build_fingerprint_changed
  const sameVerHotfix = detectStaticAssetSkew({
    compiledVersion: '1.2.8',
    domEntryScript: '/assets/index-AAA111.js',
    baselineFingerprint: first.nextBaselineFingerprint,
    remoteMeta: {
      version: '1.2.8',
      entryScript: '/assets/index-CCC333.js',
      commit: 'abcdef12',
      builtAt: '2026-12-24T18:30:00Z',
    },
  });
  assert.equal(sameVerHotfix.hasSkew, true);
  assert.equal(sameVerHotfix.reason, 'entry_hash_mismatch');
});

test('passkeyDomain guards bare-IP access and translates WebAuthn invalid-domain SecurityError into actionable Chinese guidance', () => {
  assert.equal(isBareIpHostname('127.0.0.1'), true);
  assert.equal(isBareIpHostname('[::1]'), true);
  assert.equal(isBareIpHostname('192.168.1.20'), true);
  assert.equal(isBareIpHostname('localhost'), false);
  assert.equal(isBareIpHostname('tab.example.com'), false);

  // Loopback IP guides directly to http://localhost:<port>
  const loopbackMsg = getWebAuthnDomainError({
    hostname: '127.0.0.1',
    port: '8090',
    protocol: 'http:',
  });
  assert.ok(loopbackMsg?.includes('http://localhost:8090'));

  // LAN IP guides to HTTPS domain or password login
  const lanMsg = getWebAuthnDomainError({
    hostname: '192.168.1.20',
    port: '8090',
    protocol: 'http:',
  });
  assert.ok(lanMsg?.includes('HTTPS 域名'));

  // Domain vs KTAB_RP_ID mismatch gives clear mismatch hint
  const mismatchMsg = getWebAuthnDomainError({
    hostname: 'tab.real.com',
    protocol: 'https:',
    rpId: 'tab.yourdomain.com',
  });
  assert.ok(mismatchMsg?.includes('KTAB_RP_ID'));

  // Matching domain or subdomain passes
  assert.equal(
    getWebAuthnDomainError({
      hostname: 'localhost',
      port: '8090',
      protocol: 'http:',
      rpId: 'localhost',
    }),
    null
  );
  assert.equal(
    getWebAuthnDomainError({
      hostname: 'tab.example.com',
      protocol: 'https:',
      rpId: 'example.com',
    }),
    null
  );

  // Native Chromium SecurityError ("This is an invalid domain.") is translated cleanly
  const translated = formatWebAuthnBrowserError(
    { name: 'SecurityError', message: 'This is an invalid domain.' },
    {
      action: 'login',
      hostname: '127.0.0.1',
      port: '8090',
      protocol: 'http:',
      rpId: 'localhost',
    }
  );
  assert.ok(translated.includes('http://localhost:8090'));
});

test('passkeyPopupBridge enforces strict hex nonce, leaks zero credentials in URL, and validates postMessage envelopes', () => {
  const nonce = generatePopupNonce();
  assert.match(nonce, /^[0-9a-f]{32}$/);

  const loginUrl = buildPasskeyPopupUrl('https://tab.example.com/', 'login', nonce);
  assert.equal(
    loginUrl,
    `https://tab.example.com/?ktab_pk_popup=login&nonce=${nonce}`
  );
  assert.equal(loginUrl.includes('token'), false);
  assert.equal(loginUrl.includes('email'), false);

  const parsed = parsePasskeyPopupSearch(`?ktab_pk_popup=register&nonce=${nonce}`);
  assert.deepEqual(parsed, { mode: 'register', nonce });

  // Reject invalid mode or short/non-hex nonces
  assert.equal(parsePasskeyPopupSearch(`?ktab_pk_popup=evil&nonce=${nonce}`), null);
  assert.equal(parsePasskeyPopupSearch('?ktab_pk_popup=login&nonce=short123'), null);
  assert.equal(
    parsePasskeyPopupSearch('?ktab_pk_popup=login&nonce=zzzzzzzzzzzzzzzzzzzz'),
    null
  );

  // Message envelope validation enforces exact channel and expected nonce
  assert.equal(
    isPasskeyPopupMessage(
      { channel: PASSKEY_POPUP_CHANNEL, nonce, type: 'POPUP_READY' },
      nonce
    ),
    true
  );
  assert.equal(
    isPasskeyPopupMessage(
      {
        channel: PASSKEY_POPUP_CHANNEL,
        nonce: '00112233445566778899aabbccddeeff',
        type: 'POPUP_READY',
      },
      nonce
    ),
    false
  );
});

test('freeGrid preserves arbitrary sparse heart-shaped layouts, swaps single tiles, and avoids multi-cell overlaps', () => {
  // Sparse heart-like coordinates with intentional gaps must stay intact (zero auto-reflow)
  const items = [
    { id: 'a', w: 1, h: 1 },
    { id: 'b', w: 1, h: 1 },
    { id: 'c', w: 1, h: 1 },
    { id: 'folder-1', w: 4, h: 2 },
  ];
  const saved = {
    a: { col: 2, row: 0 },
    b: { col: 4, row: 0 },
    c: { col: 3, row: 2 },
    'folder-1': { col: 6, row: 1 },
  };
  const layout = resolveFreeGridLayout(items, saved, 14);
  assert.deepEqual(layout.placements.get('a'), { id: 'a', col: 2, row: 0, w: 1, h: 1 });
  assert.deepEqual(layout.placements.get('b'), { id: 'b', col: 4, row: 0, w: 1, h: 1 });
  assert.deepEqual(layout.placements.get('c'), { id: 'c', col: 3, row: 2, w: 1, h: 1 });
  assert.deepEqual(layout.placements.get('folder-1'), {
    id: 'folder-1',
    col: 6,
    row: 1,
    w: 4,
    h: 2,
  });

  // Dropping onto an empty cell leaves all other items untouched
  const moveToEmpty = computeFreeGridDropUpdate({
    placements: layout.placements,
    movingId: 'c',
    movingW: 1,
    movingH: 1,
    targetCol: 1,
    targetRow: 4,
    maxCols: 14,
  });
  assert.deepEqual(moveToEmpty, { c: { col: 1, row: 4 } });

  // Dropping a 1x1 Link onto another 1x1 Link swaps their exact slots
  const swapUpdate = computeFreeGridDropUpdate({
    placements: layout.placements,
    movingId: 'a',
    movingW: 1,
    movingH: 1,
    targetCol: 4,
    targetRow: 0,
    maxCols: 14,
  });
  assert.deepEqual(swapUpdate, {
    a: { col: 4, row: 0 },
    b: { col: 2, row: 0 },
  });

  // Dropping a 4x2 folder onto an occupied area shifts only conflicting tiles without overlaps
  const folderMove = computeFreeGridDropUpdate({
    placements: layout.placements,
    movingId: 'folder-1',
    movingW: 4,
    movingH: 2,
    targetCol: 1,
    targetRow: 0,
    maxCols: 14,
  });
  assert.ok(folderMove);
  assert.deepEqual(folderMove['folder-1'], { col: 1, row: 0 });
  assert.ok(folderMove.a && (folderMove.a.col < 1 || folderMove.a.col >= 5 || folderMove.a.row >= 2));

  // priorityAnchorId keeps a resizing folder pinned at its anchor instead of being evicted by earlier neighbors
  const resizeItems = [
    { id: 'left-neighbor', w: 1, h: 1 },
    { id: 'right-neighbor', w: 1, h: 1 },
    { id: 'folder-resize', w: 4, h: 2 },
  ];
  const resizeSaved = {
    'left-neighbor': { col: 1, row: 0 },
    'right-neighbor': { col: 3, row: 0 },
    'folder-resize': { col: 2, row: 0 },
  };
  const anchoredLayout = resolveFreeGridLayout(resizeItems, resizeSaved, 14, 'folder-resize');
  assert.deepEqual(anchoredLayout.placements.get('folder-resize'), {
    id: 'folder-resize',
    col: 2,
    row: 0,
    w: 4,
    h: 2,
  });
  const shiftedRight = anchoredLayout.placements.get('right-neighbor');
  assert.ok(shiftedRight && (shiftedRight.col >= 6 || shiftedRight.row >= 2 || shiftedRight.col < 2));

  // Dragging a Link out of a folder (not yet in desktop placements) onto an occupied 1x1 cell shifts the occupant
  const dragOutDrop = computeFreeGridDropUpdate({
    placements: layout.placements,
    movingId: 'from-folder-bm',
    movingW: 1,
    movingH: 1,
    targetCol: 2,
    targetRow: 0,
    maxCols: 14,
  });
  assert.ok(dragOutDrop);
  assert.deepEqual(dragOutDrop['from-folder-bm'], { col: 2, row: 0 });
  assert.ok(dragOutDrop.a && (dragOutDrop.a.col !== 2 || dragOutDrop.a.row !== 0));

  // Dynamic row limit in findFirstFreeSlot scales cleanly past 200 rows without hard-clamping collisions
  const deepOccupied = new Set<string>(['0,210', '1,210']);
  const deepSlot = findFirstFreeSlot(deepOccupied, 1, 1, 4, 210);
  assert.deepEqual(deepSlot, { col: 2, row: 210 });
});

test('Extension L2 favicon helpers decode Discourse data:image URIs, sniff intranet .ico magic bytes, reject HTML WAF pages, and filter sentinel globe bytes', async () => {
  const {
    areBytesIdentical,
    dataImageUriToBlob,
    isDataImageUri,
    sniffImageMimeFromBytes,
  } = await import('../../extension/src/image.ts');

  // 1. Discourse dynamic <canvas> data:image/png;base64,... URI decoding
  const fakePngBytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x20,
  ]);
  const b64 = Buffer.from(fakePngBytes).toString('base64');
  const pngDataUri = `data:image/png;base64,${b64}`;
  assert.equal(isDataImageUri(pngDataUri), true);
  const pngBlob = dataImageUriToBlob(pngDataUri);
  assert.ok(pngBlob);
  assert.equal(pngBlob.type, 'image/png');

  // 2. Non-base64 inline URL-encoded SVG data:image/svg+xml,... decoding
  const svgDataUri =
    'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Ccircle%20cx%3D%2232%22%20cy%3D%2232%22%20r%3D%2230%22%2F%3E%3C%2Fsvg%3E';
  const svgBlob = dataImageUriToBlob(svgDataUri);
  assert.ok(svgBlob);
  assert.equal(svgBlob.type, 'image/svg+xml');

  // 3. Intranet Tomcat/Nginx serving .ico with application/octet-stream is normalized to image/x-icon
  const icoBytes = new Uint8Array([
    0x00, 0x00, 0x01, 0x00, 0x02, 0x00, 0x20, 0x20,
    0x00, 0x00, 0x01, 0x00, 0x20, 0x00, 0x68, 0x04,
  ]);
  assert.equal(sniffImageMimeFromBytes(icoBytes, 'application/octet-stream'), 'image/x-icon');

  // 4. Cloudflare 403 / intranet SSO login HTML redirect masquerading as image is strictly rejected
  const htmlChallenge = new TextEncoder().encode('<!DOCTYPE html><html><head><title>Just a moment...</title></head></html>');
  assert.equal(sniffImageMimeFromBytes(htmlChallenge, 'image/png'), null);

  // 5. Chrome /_favicon/ sentinel default grey globe byte comparison
  const sentinelGlobe = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  const sameGlobe = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  const realIcon = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 99]);
  assert.equal(areBytesIdentical(sentinelGlobe, sameGlobe), true);
  assert.equal(areBytesIdentical(sentinelGlobe, realIcon), false);
});
