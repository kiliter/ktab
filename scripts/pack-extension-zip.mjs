#!/usr/bin/env node
/**
 * 纯 Node.js 零外部依赖 PKZIP 打包脚本（无需宿主机或 Alpine 容器安装 zip 命令）
 * 将 packages/extension/dist/ 打包为同源静态资源 packages/web/public/ktab-extension.zip，
 * 随 Vite 构建直接内置入 Docker 镜像 (/pb/defaults/pb_public/ktab-extension.zip) 与 OTA 热更新包，
 * 实现 100% 自有服务器毫秒级直下（零 GitHub 网络依赖）。
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

// 标准 IEEE 802.3 CRC-32 预计算查表
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

export function crc32Buffer(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(dateObj) {
  const d = dateObj instanceof Date && !Number.isNaN(dateObj.getTime()) ? dateObj : new Date();
  const year = Math.min(2107, Math.max(1980, d.getFullYear()));
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = d.getHours();
  const minutes = d.getMinutes();
  const seconds = Math.floor(d.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

function collectFilesRecursive(baseDir, relDir = "") {
  const absDir = relDir ? path.join(baseDir, relDir) : baseDir;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const files = [];
  for (const ent of entries) {
    if (ent.name === ".DS_Store" || ent.name.startsWith("._")) continue;
    const childRel = relDir ? path.join(relDir, ent.name) : ent.name;
    if (ent.isDirectory()) {
      files.push(...collectFilesRecursive(baseDir, childRel));
    } else if (ent.isFile()) {
      files.push(childRel);
    }
  }
  return files;
}

/**
 * 将指定目录内所有文件打包为标准 PKZIP Buffer（顶层直接包含 manifest.json，兼容 macOS/Windows 解压即加载）。
 */
export function createZipFromDirectory(sourceDir) {
  const relFiles = collectFilesRecursive(sourceDir);
  if (relFiles.length === 0) {
    throw new Error(`扩展构建目录为空: ${sourceDir}`);
  }

  const localParts = [];
  const centralParts = [];
  let localOffset = 0;

  for (const relPath of relFiles) {
    const absPath = path.join(sourceDir, relPath);
    const rawData = fs.readFileSync(absPath);
    const st = fs.statSync(absPath);
    const posixName = relPath.split(path.sep).join("/");
    const nameBuf = Buffer.from(posixName, "utf8");
    const crc = crc32Buffer(rawData);
    const { dosTime, dosDate } = toDosDateTime(st.mtime);

    const deflated = zlib.deflateRawSync(rawData, { level: 9 });
    const useDeflate = deflated.length < rawData.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? deflated : rawData;
    const flags = 0x0800; // Bit 11: UTF-8 filename

    // Local File Header (30 bytes + filename)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(flags, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(rawData.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, payload);

    // Central Directory File Header (46 bytes + filename)
    const cdfh = Buffer.alloc(46);
    cdfh.writeUInt32LE(0x02014b50, 0);
    cdfh.writeUInt16LE(0x0314, 4); // UNIX + ZIP 2.0
    cdfh.writeUInt16LE(20, 6);
    cdfh.writeUInt16LE(flags, 8);
    cdfh.writeUInt16LE(method, 10);
    cdfh.writeUInt16LE(dosTime, 12);
    cdfh.writeUInt16LE(dosDate, 14);
    cdfh.writeUInt32LE(crc, 16);
    cdfh.writeUInt32LE(payload.length, 20);
    cdfh.writeUInt32LE(rawData.length, 24);
    cdfh.writeUInt16LE(nameBuf.length, 28);
    cdfh.writeUInt16LE(0, 30);
    cdfh.writeUInt16LE(0, 32);
    cdfh.writeUInt16LE(0, 34);
    cdfh.writeUInt16LE(0, 36);
    cdfh.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    cdfh.writeUInt32LE(localOffset, 42);

    centralParts.push(cdfh, nameBuf);
    localOffset += lfh.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(relFiles.length, 8);
  eocd.writeUInt16LE(relFiles.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(localOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return {
    zipBuffer: Buffer.concat([...localParts, centralBuf, eocd]),
    fileCount: relFiles.length,
    files: relFiles.map((f) => f.split(path.sep).join("/")),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const srcDir = path.join(ROOT_DIR, "packages/extension/dist");
  if (!fs.existsSync(path.join(srcDir, "manifest.json"))) {
    throw new Error(
      "缺少 packages/extension/dist/manifest.json，请先构建 @ktab/extension"
    );
  }

  const outPaths = [];
  for (let i = 2; i < process.argv.length; i++) {
    if (process.argv[i] === "--out" && process.argv[i + 1]) {
      outPaths.push(path.resolve(process.cwd(), process.argv[++i]));
    }
  }

  if (outPaths.length === 0) {
    outPaths.push(path.join(ROOT_DIR, "packages/web/public/ktab-extension.zip"));
    const webDistDir = path.join(ROOT_DIR, "packages/web/dist");
    if (fs.existsSync(webDistDir)) {
      outPaths.push(path.join(webDistDir, "ktab-extension.zip"));
    }
  }

  const { zipBuffer, fileCount } = createZipFromDirectory(srcDir);
  for (const dest of outPaths) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, zipBuffer);
  }

  const sizeKb = (zipBuffer.length / 1024).toFixed(1);
  console.log(
    `[pack-extension-zip] 已打包 ${fileCount} 个文件 (${sizeKb} KB) -> ${outPaths
      .map((p) => path.relative(ROOT_DIR, p) || p)
      .join(", ")}`
  );
}
