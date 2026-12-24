#!/usr/bin/env node
/**
 * 打包 ktab 单包原子 OTA 在线更新归档（ktab-ota-vX.Y.Z.tar.gz + .sha256）
 * 采用纯 Node.js 标准 POSIX USTAR + node:zlib gzip 编码（零外部 tar 依赖、天然免疫 macOS ._ AppleDouble 脏文件）。
 *
 * 归档结构（顶层无多余嵌套前缀）：
 *   ├── version.json
 *   ├── pb_public/       （来自 packages/web/dist）
 *   ├── pb_hooks/        （来自 packages/server/pb_hooks）
 *   └── pb_migrations/   （来自 packages/server/pb_migrations）
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

function writeOctal(buf, offset, length, value) {
  const oct = Math.max(0, Math.trunc(value)).toString(8).padStart(length - 1, "0");
  buf.write(oct.slice(-(length - 1)), offset, length - 1, "ascii");
  buf[offset + length - 1] = 0;
}

function createTarHeader(entryPath, size, isDir, mtimeSec) {
  const header = Buffer.alloc(512, 0);
  const normalized = entryPath.replace(/\\/g, "/");
  let name = normalized;
  let prefix = "";

  if (Buffer.byteLength(normalized, "utf8") > 100) {
    const slashIdx = normalized.lastIndexOf("/", 154);
    if (slashIdx <= 0) {
      throw new Error(`Tar entry path too long: ${normalized}`);
    }
    prefix = normalized.slice(0, slashIdx);
    name = normalized.slice(slashIdx + 1);
  }

  header.write(name, 0, Math.min(100, Buffer.byteLength(name)), "utf8");
  writeOctal(header, 100, 8, isDir ? 0o755 : 0o644);
  writeOctal(header, 108, 8, 0);
  writeOctal(header, 116, 8, 0);
  writeOctal(header, 124, 12, isDir ? 0 : size);
  writeOctal(header, 136, 12, mtimeSec);

  // Checksum field filled with spaces during calculation
  header.fill(0x20, 148, 156);
  header[156] = isDir ? 0x35 /* '5' */ : 0x30 /* '0' */;
  header.write("ustar\0", 257, 6, "ascii");
  header.write("00", 263, 2, "ascii");
  if (prefix) {
    header.write(prefix, 345, Math.min(155, Buffer.byteLength(prefix)), "utf8");
  }

  let sum = 0;
  for (let i = 0; i < 512; i++) sum += header[i];
  const chk = sum.toString(8).padStart(6, "0");
  header.write(chk, 148, 6, "ascii");
  header[154] = 0;
  header[155] = 0x20;
  return header;
}

export function packDirectoryToTarGz(rootDir, topEntries) {
  const chunks = [];
  const nowSec = Math.floor(Date.now() / 1000);

  function walk(relPath) {
    const absPath = path.join(rootDir, relPath);
    const st = fs.statSync(absPath);
    const posixRel = relPath.split(path.sep).join("/");
    if (st.isDirectory()) {
      const dirName = posixRel.endsWith("/") ? posixRel : `${posixRel}/`;
      chunks.push(createTarHeader(dirName, 0, true, Math.floor(st.mtimeMs / 1000) || nowSec));
      const children = fs.readdirSync(absPath).sort();
      for (const child of children) {
        if (child === ".DS_Store" || child.startsWith("._")) continue;
        walk(path.join(relPath, child));
      }
    } else if (st.isFile()) {
      const data = fs.readFileSync(absPath);
      chunks.push(
        createTarHeader(posixRel, data.length, false, Math.floor(st.mtimeMs / 1000) || nowSec)
      );
      chunks.push(data);
      const rem = data.length % 512;
      if (rem !== 0) {
        chunks.push(Buffer.alloc(512 - rem, 0));
      }
    }
  }

  for (const entry of topEntries) {
    walk(entry);
  }
  chunks.push(Buffer.alloc(1024, 0)); // EOF 2x512 zero blocks
  return zlib.gzipSync(Buffer.concat(chunks), { level: 9 });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = {
    version: process.env.KTAB_VERSION || "",
    outDir: ROOT_DIR,
  };
  for (let i = 2; i < process.argv.length; i++) {
    if (process.argv[i] === "--version" && process.argv[i + 1]) {
      opts.version = process.argv[++i];
    } else if (process.argv[i] === "--out-dir" && process.argv[i + 1]) {
      opts.outDir = path.resolve(process.cwd(), process.argv[++i]);
    }
  }

  const pkgJson = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")
  );
  const cleanVersion = String(opts.version || pkgJson.version || "1.0.0")
    .trim()
    .replace(/^[vV]/, "");
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(cleanVersion)) {
    throw new Error(`非法 SemVer 版本号: ${cleanVersion}`);
  }

  const webDist = path.join(ROOT_DIR, "packages/web/dist");
  const hooksDir = path.join(ROOT_DIR, "packages/server/pb_hooks");
  const migrationsDir = path.join(ROOT_DIR, "packages/server/pb_migrations");

  if (!fs.existsSync(path.join(webDist, "index.html"))) {
    throw new Error("缺少 packages/web/dist/index.html，请先执行 pnpm build");
  }
  if (!fs.existsSync(path.join(hooksDir, "main.pb.js"))) {
    throw new Error("缺少 packages/server/pb_hooks/main.pb.js");
  }

  // 若显式指定的打包版本与当前 packages/web/dist/version.json 不一致，自动以目标版本号重新编译前端 Bundle，杜绝编译常量与 version.json 错位
  let existingDistVer = "";
  try {
    const existingMeta = JSON.parse(
      fs.readFileSync(path.join(webDist, "version.json"), "utf8")
    );
    existingDistVer = String(existingMeta.version || "").replace(/^[vV]/, "");
  } catch {
    existingDistVer = "";
  }
  if (existingDistVer && existingDistVer !== cleanVersion) {
    console.log(
      `[pack-ota-release] 检测到目标版本 v${cleanVersion} 与现有 dist (v${existingDistVer}) 不同，正在重新编译前端静态资源...`
    );
    execFileSync("pnpm", ["--filter", "./packages/web", "build"], {
      cwd: ROOT_DIR,
      stdio: "inherit",
      env: { ...process.env, KTAB_VERSION: cleanVersion },
    });
  }

  const tmpBase = fs.existsSync("/tmp") ? "/tmp" : os.tmpdir();
  const stageRoot = fs.mkdtempSync(path.join(tmpBase, "ktab-ota-pack-"));
  try {
    fs.cpSync(webDist, path.join(stageRoot, "pb_public"), { recursive: true });
    fs.cpSync(hooksDir, path.join(stageRoot, "pb_hooks"), { recursive: true });
    fs.cpSync(migrationsDir, path.join(stageRoot, "pb_migrations"), { recursive: true });

    execFileSync(
      process.execPath,
      [
        path.join(ROOT_DIR, "scripts/write-version-json.mjs"),
        "--version",
        cleanVersion,
        "--dist-dir",
        path.join(stageRoot, "pb_public"),
        "--out",
        path.join(stageRoot, "version.json"),
        "--out",
        path.join(stageRoot, "pb_public/version.json"),
      ],
      { stdio: "inherit" }
    );

    fs.mkdirSync(opts.outDir, { recursive: true });
    const archiveName = `ktab-ota-v${cleanVersion}.tar.gz`;
    const archivePath = path.join(opts.outDir, archiveName);
    const shaPath = `${archivePath}.sha256`;

    const gzBytes = packDirectoryToTarGz(stageRoot, [
      "version.json",
      "pb_public",
      "pb_hooks",
      "pb_migrations",
    ]);
    fs.writeFileSync(archivePath, gzBytes);

    const hash = crypto.createHash("sha256").update(gzBytes).digest("hex");
    fs.writeFileSync(shaPath, `${hash}  ${archiveName}\n`, "utf8");

    const sizeKb = (gzBytes.length / 1024).toFixed(1);
    console.log(`[pack-ota-release] 已生成 ${archiveName} (${sizeKb} KB)`);
    console.log(`[pack-ota-release] SHA-256: ${hash}`);
  } finally {
    fs.rmSync(stageRoot, { recursive: true, force: true });
  }
}
