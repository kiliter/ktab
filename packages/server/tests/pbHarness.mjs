import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOOKS_DIR = path.resolve(__dirname, "../pb_hooks");

/**
 * Loads a PocketBase Goja CommonJS hook inside an isolated `node:vm` context.
 * Intentionally omits Node-only globals (`Buffer`, `URL`, `TextEncoder`, `atob`, `btoa`, `crypto`)
 * so any accidental non-Goja API usage fails unit tests immediately!
 */
export function loadGojaHook(filename) {
  const fullPath = path.join(HOOKS_DIR, filename);
  const code = fs.readFileSync(fullPath, "utf8");
  const mod = { exports: {} };
  const sandbox = {
    module: mod,
    exports: mod.exports,
    console,
    toString(val) {
      if (Array.isArray(val)) return Buffer.from(val).toString("utf8");
      if (Buffer.isBuffer(val)) return val.toString("utf8");
      return String(val ?? "");
    },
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
      return typeof val === "string" ? val : JSON.stringify(val);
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

export function createMockPbEnv({ curlHandler } = {}) {
  installGojaGlobals();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ktab-pb-test-"));
  const dataDbPath = path.join(tmpDir, "data.db");
  fs.writeFileSync(dataDbPath, Buffer.alloc(24576, 0x42)); // 24 KB dummy sqlite db

  const collections = new Map([
    ["users", new MockCollection("users")],
    ["groups", new MockCollection("groups")],
    ["totp_secrets", new MockCollection("totp_secrets")],
    ["passkeys", new MockCollection("passkeys")],
    ["system_webdav", new MockCollection("system_webdav")],
  ]);

  const tables = new Map();
  for (const name of collections.keys()) {
    tables.set(name, []);
  }

  const kvStore = new Map();
  const cmdCalls = [];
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
    findRecordsByFilter(colName, filter) {
      const list = [...(tables.get(colName) || [])];
      if (filter === "enabled = true") {
        return list.filter((r) => r.getBool("enabled"));
      }
      return list.reverse();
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
  };

  // STRICT PocketBase Goja `$os` surface — intentionally NO `stat()`!
  const mockOs = {
    getenv: (k) => process.env[k] || "",
    dirFS: (dir) => ({ __dirFS: dir }),
    readFile: (p) => Array.from(fs.readFileSync(p)),
    writeFile: (p, data) => fs.writeFileSync(p, data),
    readDir: (p) =>
      fs.readdirSync(p).map((entryName) => ({
        name: () => entryName,
      })),
    remove: (p) => fs.unlinkSync(p),
    removeAll: (p) => fs.rmSync(p, { recursive: true, force: true }),
    mkdir: (p) => fs.mkdirSync(p),
    mkdirAll: (p) => fs.mkdirSync(p, { recursive: true }),
    rename: (a, b) => fs.renameSync(a, b),
    tempDir: () => os.tmpdir(),
    getwd: () => tmpDir,
    cmd(bin, ...args) {
      cmdCalls.push({ bin, args });
      return {
        output() {
          if (bin === "stat" && args[0] === "-c" && args[1] === "%s") {
            const target = args[2];
            const st = fs.statSync(target);
            return Array.from(Buffer.from(`${st.size}\n`, "utf8"));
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
      let s = "";
      for (let i = 0; i < len; i++) s += chars[i % chars.length];
      return s;
    },
    hs256(data, key) {
      return `hs256_${String(key).slice(0, 6)}_${String(data).length}`;
    },
  };

  function makeEvent({ auth = null, body = {}, pathParams = {}, headers = {} } = {}) {
    const resHeaders = new Map();
    const res = {
      status: 0,
      body: null,
      file: null,
      headers: resHeaders,
    };
    const e = {
      auth,
      request: {
        context() {
          return { __goContext: "http_request" };
        },
        pathValue(key) {
          return pathParams[key] || "";
        },
        header: {
          get(k) {
            return headers[k] || headers[k.toLowerCase()] || "";
          },
        },
      },
      requestInfo() {
        return { body };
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
    tmpDir,
    makeEvent,
    cleanup,
  };
}
