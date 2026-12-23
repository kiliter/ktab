import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const publicDir = path.join(pkgRoot, 'public');
const distDir = path.join(pkgRoot, 'dist');

async function buildExtension() {
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });

  // Copy manifest.json, newtab.html, popup.html, icons/* into dist/
  await cp(publicDir, distDir, { recursive: true });

  // Bundle all 3 MV3 entrypoints as self-contained ES modules
  await esbuild.build({
    entryPoints: {
      background: path.join(pkgRoot, 'src/background.ts'),
      newtab: path.join(pkgRoot, 'src/newtab/newtab.ts'),
      popup: path.join(pkgRoot, 'src/popup/popup.ts'),
    },
    outdir: distDir,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'chrome120',
    minify: true,
    sourcemap: false,
    legalComments: 'none',
    logLevel: 'info',
  });

  console.log(`[ktab/extension] Built Chrome MV3 package cleanly -> ${distDir}`);
}

buildExtension().catch((err) => {
  console.error('[ktab/extension] Build failed:', err);
  process.exit(1);
});
