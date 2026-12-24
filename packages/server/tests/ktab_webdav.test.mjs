import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createMockPbEnv, loadGojaHook, MockRecord } from "./pbHarness.mjs";

const webdav = loadGojaHook("ktab_webdav.js");

function makeAdmin(app, id = "admin_1") {
  const rec = new MockRecord(app.findCollectionByNameOrId("users"), {
    id,
    email: "admin@ktab.local",
    name: "Admin",
    role: "admin",
  });
  app.save(rec);
  return rec;
}

function makeMember(app, id = "member_1") {
  const rec = new MockRecord(app.findCollectionByNameOrId("users"), {
    id,
    email: "member@ktab.local",
    name: "Member",
    role: "member",
  });
  app.save(rec);
  return rec;
}

test("WebDAV routes reject unauthenticated (401) and non-admin (403) requests", () => {
  const env = createMockPbEnv();
  try {
    const member = makeMember(env.app);
    const { e: eUnauth, res: rUnauth } = env.makeEvent({ auth: null });
    webdav.handleGetWebdavConfig(eUnauth, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rUnauth.status, 401);

    const { e: eMember, res: rMember } = env.makeEvent({ auth: member });
    webdav.handleGetWebdavConfig(eMember, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rMember.status, 403);
  } finally {
    env.cleanup();
  }
});

test("GET config parses Goja JSONRaw empty [] without ghost 0B rows and reads real data.db size without os.stat", () => {
  const env = createMockPbEnv();
  try {
    const admin = makeAdmin(env.app);
    assert.equal("stat" in env.os, false, "Harness must enforce absence of $os.stat");

    const { e, res } = env.makeEvent({ auth: admin });
    webdav.handleGetWebdavConfig(e, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.history, []);
    assert.equal(res.body.dbSizeBytes, 24576);
    assert.equal(res.body.hasPassword, false);
    assert.equal("password" in res.body, false);
  } finally {
    env.cleanup();
  }
});

test("POST config saves credentials safely and preserves existing password when omitted", () => {
  const env = createMockPbEnv();
  try {
    const admin = makeAdmin(env.app);

    // 1. Save initial config with Chinese WebDAV path & password
    const { e: e1, res: r1 } = env.makeEvent({
      auth: admin,
      body: {
        enabled: true,
        url: "https://pan.kiliter.cn:9527/dav/备份/",
        username: "kiliter@qq.com",
        password: "secret-app-password",
        remoteDir: "ktab",
        autoIntervalHours: 24,
        keepLocalCount: 3,
      },
    });
    webdav.handleSaveWebdavConfig(e1, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(r1.status, 200);
    assert.equal(r1.body.config.url, "https://pan.kiliter.cn:9527/dav/备份");
    assert.equal(r1.body.config.hasPassword, true);
    assert.equal(r1.body.config.keepLocalCount, 3);

    // 2. Save again omitting password -> existing password must be retained
    const { e: e2, res: r2 } = env.makeEvent({
      auth: admin,
      body: {
        enabled: true,
        url: "https://pan.kiliter.cn:9527/dav/备份",
        username: "kiliter@qq.com",
        remoteDir: "ktab",
        autoIntervalHours: 12,
        keepLocalCount: 3,
      },
    });
    webdav.handleSaveWebdavConfig(e2, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(r2.status, 200);
    assert.equal(r2.body.config.hasPassword, true);
    assert.equal(r2.body.config.autoIntervalHours, 12);
  } finally {
    env.cleanup();
  }
});

test("POST test percent-encodes Chinese WebDAV path segments and handles PROPFIND 207", () => {
  const curlInvocations = [];
  const env = createMockPbEnv({
    curlHandler: (args) => {
      curlInvocations.push(args);
      return "207";
    },
  });
  try {
    const admin = makeAdmin(env.app);
    const { e, res } = env.makeEvent({
      auth: admin,
      body: {
        url: "https://pan.kiliter.cn:9527/dav/备份",
        username: "kiliter@qq.com",
        password: "pw",
      },
    });
    webdav.handleTestWebdav(e, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.httpCode, 207);
    const targetUrl = curlInvocations[0][curlInvocations[0].length - 1];
    assert.equal(targetUrl, "https://pan.kiliter.cn:9527/dav/%E5%A4%87%E4%BB%BD/");
  } finally {
    env.cleanup();
  }
});

test("POST backup creates SQLite ZIP with non-nil request context, uploads to encoded WebDAV URL, records history, and prunes old zips + .attrs", () => {
  const curlInvocations = [];
  const env = createMockPbEnv({
    curlHandler: (args) => {
      curlInvocations.push(args);
      if (args.includes("MKCOL")) return "201";
      if (args.includes("-T")) return "201";
      return "200";
    },
  });
  try {
    const admin = makeAdmin(env.app);

    // Pre-seed 2 older backup zips + .attrs to verify retention pruning (keepLocalCount = 2)
    const backupsDir = path.join(env.tmpDir, "backups");
    fs.mkdirSync(backupsDir, { recursive: true });
    for (const old of ["ktab-sqlite-20250101-010000.zip", "ktab-sqlite-20250102-010000.zip"]) {
      fs.writeFileSync(path.join(backupsDir, old), "oldzip");
      fs.writeFileSync(path.join(backupsDir, old + ".attrs"), "{}");
    }

    const { e: eCfg } = env.makeEvent({
      auth: admin,
      body: {
        enabled: true,
        url: "https://pan.kiliter.cn:9527/dav/备份",
        username: "kiliter@qq.com",
        password: "pw",
        remoteDir: "ktab",
        autoIntervalHours: 24,
        keepLocalCount: 2,
      },
    });
    webdav.handleSaveWebdavConfig(eCfg, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    const { e, res } = env.makeEvent({ auth: admin, body: {} });
    webdav.handleRunWebdavBackup(e, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.httpCode, 201);
    assert.equal(res.body.sizeBytes, 1028);
    assert.match(res.body.fileName, /^ktab-sqlite-\d{8}-\d{6}\.zip$/);
    assert.ok(
      res.body.remoteUrl.startsWith("https://pan.kiliter.cn:9527/dav/%E5%A4%87%E4%BB%BD/ktab/ktab-sqlite-"),
      `Expected encoded remoteUrl, got: ${res.body.remoteUrl}`
    );

    // History must have exactly 1 valid structured record
    assert.equal(res.body.config.history.length, 1);
    assert.equal(res.body.config.history[0].ok, true);
    assert.equal(res.body.config.history[0].sizeBytes, 1028);

    // Oldest zip & its .attrs must be pruned (2 remaining zips)
    const remainingZips = fs.readdirSync(backupsDir).filter((f) => f.endsWith(".zip"));
    assert.equal(remainingZips.length, 2);
    assert.equal(fs.existsSync(path.join(backupsDir, "ktab-sqlite-20250101-010000.zip")), false);
    assert.equal(fs.existsSync(path.join(backupsDir, "ktab-sqlite-20250101-010000.zip.attrs")), false);
  } finally {
    env.cleanup();
  }
});

test("POST sqlite/download uses non-nil request context and streams ZIP via e.fileFS", () => {
  const env = createMockPbEnv();
  try {
    const admin = makeAdmin(env.app);
    const { e, res } = env.makeEvent({ auth: admin });
    webdav.handleDownloadSqliteBackup(e, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    assert.equal(res.status, 200);
    assert.ok(res.file);
    assert.equal(res.file.size, 1028);
    assert.equal(res.headers.get("Content-Type"), "application/zip");
    assert.match(res.headers.get("Content-Disposition"), /attachment; filename="ktab-sqlite-/);
  } finally {
    env.cleanup();
  }
});

test("Scheduled cron backup uses app.rootCmd.context() and runs only when due", () => {
  let putCount = 0;
  const env = createMockPbEnv({
    curlHandler: (args) => {
      if (args.includes("-T")) putCount++;
      return "201";
    },
  });
  try {
    const admin = makeAdmin(env.app);
    const { e: eCfg } = env.makeEvent({
      auth: admin,
      body: {
        enabled: true,
        url: "https://dav.example.com/dav",
        username: "u",
        password: "p",
        remoteDir: "ktab",
        autoIntervalHours: 6,
        keepLocalCount: 5,
      },
    });
    webdav.handleSaveWebdavConfig(eCfg, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    // First cron trigger: last_backup_at_ms is 0 -> due -> executes backup!
    webdav.runScheduledWebdavBackup({ app: env.app, os: env.os });
    assert.equal(putCount, 1);

    // Second immediate trigger: within 6h -> skipped!
    webdav.runScheduledWebdavBackup({ app: env.app, os: env.os });
    assert.equal(putCount, 1);
  } finally {
    env.cleanup();
  }
});

test("WebDAV backup mutex lock via $app.store() prevents concurrent manual/download/cron backup collisions and releases cleanly", () => {
  let activeUploads = 0;
  let totalUploads = 0;
  let concurrentManualStatus = 0;
  let concurrentDownloadStatus = 0;
  let envRef = null;
  let adminRef = null;

  const env = createMockPbEnv({
    curlHandler: (args) => {
      if (args.includes("-T")) {
        activeUploads++;
        totalUploads++;
        assert.equal(activeUploads, 1, "Mutex must prevent re-entrant backup execution");

        // Simulate same-second concurrent manual backup, sqlite download, and hourly cron firing mid-upload!
        const { e: eManual2, res: rManual2 } = envRef.makeEvent({ auth: adminRef, body: {} });
        webdav.handleRunWebdavBackup(eManual2, {
          app: envRef.app,
          os: envRef.os,
          RecordCtor: envRef.RecordCtor,
        });
        concurrentManualStatus = rManual2.status;

        const { e: eDl, res: rDl } = envRef.makeEvent({ auth: adminRef });
        webdav.handleDownloadSqliteBackup(eDl, {
          app: envRef.app,
          os: envRef.os,
          RecordCtor: envRef.RecordCtor,
        });
        concurrentDownloadStatus = rDl.status;

        webdav.runScheduledWebdavBackup({ app: envRef.app, os: envRef.os });

        activeUploads--;
        return "201";
      }
      return "201";
    },
  });
  envRef = env;

  try {
    const admin = makeAdmin(env.app);
    adminRef = admin;

    const { e: eCfg } = env.makeEvent({
      auth: admin,
      body: {
        enabled: true,
        url: "https://dav.example.com/dav",
        username: "u",
        password: "p",
        remoteDir: "ktab",
        autoIntervalHours: 1,
        keepLocalCount: 5,
      },
    });
    webdav.handleSaveWebdavConfig(eCfg, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    const { e: e1, res: r1 } = env.makeEvent({ auth: admin, body: {} });
    webdav.handleRunWebdavBackup(e1, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(r1.status, 200);
    assert.equal(concurrentManualStatus, 409);
    assert.equal(concurrentDownloadStatus, 409);
    assert.equal(totalUploads, 1, "Cron must skip while manual backup holds lock");

    // Lock is released in finally -> subsequent backup succeeds normally
    const { e: e2, res: r2 } = env.makeEvent({ auth: admin, body: {} });
    webdav.handleRunWebdavBackup(e2, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(r2.status, 200);
    assert.equal(totalUploads, 2);
  } finally {
    env.cleanup();
  }
});
