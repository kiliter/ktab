import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOOKS_DIR = path.resolve(__dirname, "../pb_hooks");
const SANDBOX_TMP = fs.existsSync("/tmp") ? "/tmp" : os.tmpdir();

function readCString(buf, start, len) {
  let end = start;
  const max = start + len;
  while (end < max && buf[end] !== 0) end++;
  return buf.subarray(start, end).toString("utf8");
}

function parseTarGzEntries(tarGzPath) {
  const raw = zlib.gunzipSync(fs.readFileSync(tarGzPath));
  const entries = [];
  let offset = 0;
  while (offset + 512 <= raw.length) {
    const hdr = raw.subarray(offset, offset + 512);
    let allZero = true;
    for (let i = 0; i < 512; i++) {
      if (hdr[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;

    const name = readCString(hdr, 0, 100);
    const prefix = readCString(hdr, 345, 155);
    const fullName = prefix ? `${prefix}/${name}` : name;
    const sizeOct = readCString(hdr, 124, 12).trim();
    const size = parseInt(sizeOct || "0", 8) || 0;
    const typeFlag = hdr[156] === 0 ? "0" : String.fromCharCode(hdr[156]);
    const dataStart = offset + 512;
    const data = raw.subarray(dataStart, dataStart + size);
    entries.push({ name: fullName, typeFlag, data });
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return entries;
}

function findSymlinksRecursive(rootDir) {
  const found = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isSymbolicLink()) found.push(full);
      else if (ent.isDirectory()) walk(full);
    }
  }
  if (fs.existsSync(rootDir)) walk(rootDir);
  return found;
}

/**
 * Loads a PocketBase Goja CommonJS hook inside an isolated `node:vm` context.
 * Intentionally omits Node-only globals (`Buffer`, `URL`, `TextEncoder`, `atob`, `btoa`, `crypto`)
 * so any accidental non-Goja API usage fails unit tests immediately!
 */
export function loadGojaHook(filename, extraGlobals = {}) {
  const fullPath = path.join(HOOKS_DIR, filename);
  const code = fs.readFileSync(fullPath, "utf8");
  const mod = { exports: {} };
  const sandbox = {
    module: mod,
    exports: mod.exports,
    console,
    __hooks: HOOKS_DIR,
    require(target) {
      return loadGojaHook(path.basename(String(target)));
    },
    toString(val) {
      if (Array.isArray(val)) return Buffer.from(val).toString("utf8");
      if (Buffer.isBuffer(val)) return val.toString("utf8");
      return String(val ?? "");
    },
    ...extraGlobals,
  };
  const wrapped = `(function(module, exports) {\n${code}\n})`;
  const fn = vm.runInNewContext(wrapped, sandbox, { filename: fullPath });
  fn(mod, mod.exports);
  return mod.exports;
}

/**
 * Strict PocketBase v0.25.9 Goja JSVM Fidelity Harness.
 *
 * Intentionally enforces real PocketBase Goja runtime quirks so server bugs are caught in `pnpm test`:
 * 1. `$os` ONLY exports PocketBase's real methods (NO `os.stat`!).
 * 2. `Record.get(jsonField)` returns `Array<number>` bytes (Go `types.JSONRaw`, e.g. `[91, 93]` for `"[]"`)
 *    while `Record.getString(jsonField)` returns the UTF-8 JSON string.
 * 3. `app.createBackup(ctx, name)` throws `cannot create context from nil parent` when `ctx` is null/undefined!
 * 4. Global `toString(bytes)` converts `Array<number>` / `Buffer` to UTF-8 string just like PocketBase Goja.
 */

const JSON_FIELDS = new Set(["history", "environments", "appearance", "engines"]);

function sortJsonKeysLikeGoMarshal(val) {
  if (Array.isArray(val)) {
    return val.map(sortJsonKeysLikeGoMarshal);
  }
  if (val && typeof val === "object") {
    const sorted = {};
    for (const k of Object.keys(val).sort()) {
      sorted[k] = sortJsonKeysLikeGoMarshal(val[k]);
    }
    return sorted;
  }
  return val;
}

export function installGojaGlobals() {
  globalThis.toString = (val) => {
    if (Array.isArray(val)) return Buffer.from(val).toString("utf8");
    if (Buffer.isBuffer(val)) return val.toString("utf8");
    return String(val ?? "");
  };
}

export class MockCollection {
  constructor(name) {
    this.id = `col_${name}`;
    this.name = name;
  }
}

export class MockRecord {
  constructor(collection, initial = {}) {
    this.collection = collection;
    this.id = initial.id || `rec_${Math.random().toString(36).slice(2, 12)}`;
    this._data = {
      created: new Date().toISOString(),
      ...initial,
    };
    this._password = "";
  }

  set(key, val) {
    if (key === "id" && typeof val === "string" && val) {
      this.id = val;
    }
    this._data[key] = val;
  }

  setPassword(pwd) {
    this._password = String(pwd);
  }

  validatePassword(pwd) {
    return this._password === String(pwd);
  }

  ignoreEmailVisibility() {}

  newAuthToken() {
    return `pb_jwt_${this.id}`;
  }

  get(key) {
    const val = this._data[key];
    // Faithfully emulate PocketBase Goja `types.JSONRaw` returning byte array!
    if (JSON_FIELDS.has(key)) {
      const jsonStr = typeof val === "string" ? val : JSON.stringify(val ?? null);
      return Array.from(Buffer.from(jsonStr, "utf8"));
    }
    return val;
  }

  getString(key) {
    const val = this._data[key];
    if (val === undefined || val === null) return "";
    if (JSON_FIELDS.has(key)) {
      const normalized =
        typeof val === "string"
          ? JSON.stringify(sortJsonKeysLikeGoMarshal(JSON.parse(val)))
          : JSON.stringify(sortJsonKeysLikeGoMarshal(val));
      return normalized;
    }
    return String(val);
  }

  getBool(key) {
    return Boolean(this._data[key]);
  }

  getInt(key) {
    const n = Number(this._data[key]);
    return Number.isFinite(n) ? Math.trunc(n) : 0;
  }

  getFloat(key) {
    const n = Number(this._data[key]);
    return Number.isFinite(n) ? n : 0;
  }
}

export function createMockPbEnv({
  curlHandler,
  getentHandler,
  unzipHandler,
  restoreHandler,
  envOverrides = {},
} = {}) {
  installGojaGlobals();
  const tmpDir = fs.mkdtempSync(path.join(SANDBOX_TMP, "ktab-pb-test-"));
  const dataDbPath = path.join(tmpDir, "data.db");
  fs.writeFileSync(dataDbPath, Buffer.alloc(24576, 0x42)); // 24 KB dummy sqlite db

  const collections = new Map([
    ["users", new MockCollection("users")],
    ["groups", new MockCollection("groups")],
    ["bookmarks", new MockCollection("bookmarks")],
    ["wallpapers", new MockCollection("wallpapers")],
    ["user_settings", new MockCollection("user_settings")],
    ["totp_secrets", new MockCollection("totp_secrets")],
    ["passkeys", new MockCollection("passkeys")],
    ["agent_tokens", new MockCollection("agent_tokens")],
    ["system_webdav", new MockCollection("system_webdav")],
    ["system_update", new MockCollection("system_update")],
  ]);

  const tables = new Map();
  for (const name of collections.keys()) {
    tables.set(name, []);
  }

  const kvStore = new Map();
  const cmdCalls = [];
  const startedCmds = [];
  const restoreCalls = [];
  const goRootCtx = { __goContext: "root" };

  const app = {
    rootCmd: {
      context() {
        return goRootCtx;
      },
    },
    dataDir() {
      return tmpDir;
    },
    store() {
      return {
        get: (k) => kvStore.get(k),
        set: (k, v) => kvStore.set(k, v),
        remove: (k) => kvStore.delete(k),
      };
    },
    findCollectionByNameOrId(name) {
      const col = collections.get(name);
      if (!col) throw new Error(`Collection not found: ${name}`);
      return col;
    },
    countRecords(colName) {
      return (tables.get(colName) || []).length;
    },
    save(rec) {
      const colName = rec.collection?.name;
      if (!colName || !tables.has(colName)) {
        throw new Error(`Unknown collection: ${colName}`);
      }
      const list = tables.get(colName);
      const idx = list.findIndex((r) => r.id === rec.id);
      if (idx >= 0) list[idx] = rec;
      else list.push(rec);
    },
    delete(rec) {
      const colName = rec.collection?.name;
      const list = tables.get(colName) || [];
      const idx = list.findIndex((r) => r.id === rec.id);
      if (idx >= 0) list.splice(idx, 1);
    },
    findRecordById(colName, id) {
      const found = (tables.get(colName) || []).find((r) => r.id === id);
      if (!found) throw new Error(`Record not found: ${colName}/${id}`);
      return found;
    },
    findFirstRecordByData(colName, field, value) {
      const found = (tables.get(colName) || []).find((r) => r.getString(field) === String(value));
      if (!found) throw new Error(`Record not found: ${colName} ${field}=${value}`);
      return found;
    },
    findRecordsByFilter(colName, filter, sort, limit, offset, params) {
      let list = [...(tables.get(colName) || [])];
      if (filter === "enabled = true") {
        list = list.filter((r) => r.getBool("enabled"));
      } else if (
        typeof filter === "string" &&
        filter.includes("user = {:uid}") &&
        params &&
        params.uid !== undefined
      ) {
        list = list.filter((r) => r.getString("user") === String(params.uid));
      } else if (
        typeof filter === "string" &&
        filter.includes("user = {:user}") &&
        params &&
        params.user !== undefined
      ) {
        list = list.filter((r) => r.getString("user") === String(params.user));
      }
      if (typeof sort === "string" && sort.startsWith("sort_order")) {
        list.sort((a, b) => a.getFloat("sort_order") - b.getFloat("sort_order"));
      } else {
        list.reverse();
      }
      if (typeof limit === "number" && limit > 0) {
        const start = typeof offset === "number" && offset > 0 ? offset : 0;
        list = list.slice(start, start + limit);
      }
      return list;
    },
    runInTransaction(fn) {
      return fn(app);
    },
    createBackup(ctx, name) {
      // Strictly reproduce PocketBase Go `context.WithTimeout(ctx, ...)` panic on nil ctx!
      if (!ctx || !ctx.__goContext) {
        throw new Error("[PANIC RECOVER] cannot create context from nil parent");
      }
      const backupsDir = path.join(tmpDir, "backups");
      fs.mkdirSync(backupsDir, { recursive: true });
      const zipPath = path.join(backupsDir, name);
      // Create a realistic non-empty ZIP header payload + .attrs sidecar like PocketBase
      fs.writeFileSync(zipPath, Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(1024, 0x5a)]));
      fs.writeFileSync(zipPath + ".attrs", JSON.stringify({ contentType: "application/zip" }));
    },
    restoreBackup(ctx, name) {
      if (!ctx || !ctx.__goContext) {
        throw new Error("[PANIC RECOVER] cannot create context from nil parent");
      }
      const zipPath = path.join(tmpDir, "backups", name);
      if (!fs.existsSync(zipPath)) {
        throw new Error(`Backup not found: ${name}`);
      }
      const head = fs.readFileSync(zipPath).subarray(0, 4);
      if (head[0] !== 0x50 || head[1] !== 0x4b || head[2] !== 0x03 || head[3] !== 0x04) {
        throw new Error(`Invalid zip archive: ${name}`);
      }
      restoreCalls.push({ name, zipPath });
      if (typeof restoreHandler === "function") {
        restoreHandler(name, zipPath);
      }
    },
  };

  // STRICT PocketBase Goja `$os` surface — intentionally NO `stat()`, and enforces Go `perm` argument on writeFile/mkdirAll!
  const mockOs = {
    getenv: (k) =>
      Object.prototype.hasOwnProperty.call(envOverrides, k)
        ? String(envOverrides[k] ?? "")
        : process.env[k] || "",
    dirFS: (dir) => ({ __dirFS: dir }),
    readFile: (p) => Array.from(fs.readFileSync(p)),
    writeFile: (p, data, perm) => {
      if (typeof perm !== "number" || perm <= 0) {
        throw new Error(`PocketBase Goja os.writeFile requires positive FileMode perm, got: ${perm}`);
      }
      const buf = Array.isArray(data) ? Buffer.from(data) : data;
      fs.writeFileSync(p, buf, { mode: perm });
    },
    readDir: (p) =>
      fs.readdirSync(p).map((entryName) => ({
        name: () => entryName,
      })),
    remove: (p) => fs.unlinkSync(p),
    removeAll: (p) => fs.rmSync(p, { recursive: true, force: true }),
    mkdir: (p, perm = 0o755) => fs.mkdirSync(p, { mode: perm }),
    mkdirAll: (p, perm) => {
      if (typeof perm !== "number" || perm <= 0) {
        throw new Error(`PocketBase Goja os.mkdirAll requires positive FileMode perm, got: ${perm}`);
      }
      fs.mkdirSync(p, { recursive: true, mode: perm });
    },
    rename: (a, b) => fs.renameSync(a, b),
    tempDir: () => SANDBOX_TMP,
    getwd: () => tmpDir,
    cmd(bin, ...args) {
      cmdCalls.push({ bin, args });
      return {
        start() {
          startedCmds.push({ bin, args });
        },
        output() {
          if (bin === "stat" && args[0] === "-c" && args[1] === "%s") {
            const target = args[2];
            const st = fs.statSync(target);
            return Array.from(Buffer.from(`${st.size}\n`, "utf8"));
          }
          if (bin === "head" && args[0] === "-c") {
            const count = Number(args[1] || 0);
            const target = args[2];
            const buf = fs.readFileSync(target).subarray(0, count);
            return Array.from(buf);
          }
          if (bin === "unzip" && args[0] === "-l") {
            const target = args[1];
            if (typeof unzipHandler === "function") {
              const out = unzipHandler(target, args);
              return Array.from(Buffer.from(String(out ?? ""), "utf8"));
            }
            return Array.from(
              Buffer.from(
                "Archive:  " + target + "\n  Length      Date    Time    Name\n  24576  2026-12-24 01:00   data.db\n",
                "utf8"
              )
            );
          }
          if (bin === "sha256sum" || (bin === "shasum" && args[0] === "-a")) {
            const target = bin === "sha256sum" ? args[0] : args[2];
            const digest = crypto
              .createHash("sha256")
              .update(fs.readFileSync(target))
              .digest("hex");
            return Array.from(Buffer.from(`${digest}  ${path.basename(target)}\n`, "utf8"));
          }
          if (bin === "tar") {
            if (args[0] === "-tzf") {
              const items = parseTarGzEntries(args[1]).map((e) => e.name);
              return Array.from(Buffer.from(items.join("\n") + "\n", "utf8"));
            }
            if (args[0] === "-xzf" && args[2] === "-C") {
              const destDir = args[3];
              for (const ent of parseTarGzEntries(args[1])) {
                const targetPath = path.join(destDir, ent.name);
                if (ent.typeFlag === "5" || ent.name.endsWith("/")) {
                  fs.mkdirSync(targetPath, { recursive: true });
                } else {
                  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
                  fs.writeFileSync(targetPath, ent.data);
                }
              }
              return [];
            }
          }
          if (bin === "find" && args[1] === "-type" && args[2] === "l") {
            const links = findSymlinksRecursive(args[0]);
            return Array.from(Buffer.from(links.join("\n"), "utf8"));
          }
          if (bin === "getent" && typeof getentHandler === "function") {
            const out = getentHandler(args);
            return Array.from(Buffer.from(String(out ?? ""), "utf8"));
          }
          if (bin === "curl") {
            const out = curlHandler ? curlHandler(args) : "201";
            return Array.from(Buffer.from(String(out), "utf8"));
          }
          throw new Error(`Unexpected cmd in test: ${bin} ${args.join(" ")}`);
        },
      };
    },
  };

  const security = {
    randomString(len) {
      const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
      const bytes = crypto.randomBytes(len);
      let s = "";
      for (let i = 0; i < len; i++) s += chars[bytes[i] % chars.length];
      return s;
    },
    hs256(data, key) {
      return crypto
        .createHmac("sha256", String(key))
        .update(String(data))
        .digest("hex");
    },
    equal(a, b) {
      const bufA = Buffer.from(String(a ?? ""), "utf8");
      const bufB = Buffer.from(String(b ?? ""), "utf8");
      if (bufA.length !== bufB.length) return false;
      return crypto.timingSafeEqual(bufA, bufB);
    },
  };

  function makeEvent({
    auth = null,
    body = {},
    pathParams = {},
    headers = {},
    query = {},
    realIP = "",
  } = {}) {
    const resHeaders = new Map();
    const res = {
      status: 0,
      body: null,
      file: null,
      headers: resHeaders,
    };
    const e = {
      auth,
      realIP() {
        return realIP;
      },
      request: {
        context() {
          return { __goContext: "http_request" };
        },
        pathValue(key) {
          return pathParams[key] || "";
        },
        header: {
          get(k) {
            const target = String(k || "").toLowerCase();
            for (const [hk, hv] of Object.entries(headers)) {
              if (hk.toLowerCase() === target) return hv;
            }
            return "";
          },
        },
        url: {
          rawQuery: Object.entries(query)
            .map(([qk, qv]) => `${encodeURIComponent(qk)}=${encodeURIComponent(String(qv))}`)
            .join("&"),
        },
      },
      requestInfo() {
        return { body, query };
      },
      response: {
        header() {
          return {
            set(k, v) {
              resHeaders.set(k, v);
            },
          };
        },
      },
      json(status, data) {
        res.status = status;
        res.body = JSON.parse(JSON.stringify(data));
        return res;
      },
      fileFS(fsys, filename) {
        const full = path.join(fsys.__dirFS, filename);
        if (!fs.existsSync(full)) {
          throw new Error(`fileFS target missing: ${full}`);
        }
        res.status = 200;
        res.file = { dir: fsys.__dirFS, filename, size: fs.statSync(full).size };
        return res;
      },
    };
    return { e, res };
  }

  function cleanup() {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return {
    app,
    os: mockOs,
    security,
    RecordCtor: MockRecord,
    tables,
    cmdCalls,
    startedCmds,
    restoreCalls,
    tmpDir,
    makeEvent,
    cleanup,
  };
}
