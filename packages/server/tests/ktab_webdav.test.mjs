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

    // 2. Save again omitting password -> existing password must be retained, and empty remoteDir "" must not be overwritten with fallback
    const { e: e2, res: r2 } = env.makeEvent({
      auth: admin,
      body: {
        enabled: true,
        url: "https://pan.kiliter.cn:9527/dav/备份",
        username: "kiliter@qq.com",
        remoteDir: "",
        autoIntervalHours: 12,
        keepLocalCount: 3,
      },
    });
    webdav.handleSaveWebdavConfig(e2, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(r2.status, 200);
    assert.equal(r2.body.config.hasPassword, true);
    assert.equal(r2.body.config.autoIntervalHours, 12);
    assert.equal(r2.body.config.remoteDir, "");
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

test("POST webdav/backups parses PROPFIND 207 XML across namespaces, skips directories/non-zips, sorts newest first, and handles 404 empty dir", () => {
  const propfindXml = `<?xml version="1.0" encoding="utf-8"?>
<D:multistatus xmlns:D="DAV:">
  <D:response>
    <D:href>/dav/%E5%A4%87%E4%BB%BD/ktab/</D:href>
    <D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat>
  </D:response>
  <D:response>
    <D:href>/dav/%E5%A4%87%E4%BB%BD/ktab/ktab-sqlite-20261220-080000.zip</D:href>
    <D:propstat><D:prop>
      <D:getcontentlength>102400</D:getcontentlength>
      <D:getlastmodified>Sun, 20 Dec 2026 08:00:00 GMT</D:getlastmodified>
      <D:resourcetype/>
    </D:prop></D:propstat>
  </D:response>
  <response xmlns="DAV:">
    <href>/dav/%E5%A4%87%E4%BB%BD/ktab/ktab-sqlite-20261224-123000.zip</href>
    <propstat>
      <prop>
        <getcontentlength>204800</getcontentlength>
        <getlastmodified>Thu, 24 Dec 2026 12:30:00 GMT</getlastmodified>
        <resourcetype/>
      </prop>
      <status>HTTP/1.1 200 OK</status>
    </propstat>
    <propstat>
      <prop><getcontentlength>999999</getcontentlength></prop>
      <status>HTTP/1.1 404 Not Found</status>
    </propstat>
  </response>
  <d:response xmlns:d="DAV:">
    <d:href>/dav/%E5%A4%87%E4%BB%BD/ktab/readme.txt</d:href>
    <d:propstat><d:prop><d:getcontentlength>12</d:getcontentlength></d:prop></d:propstat>
  </d:response>
</D:multistatus>`;

  let mode = "207";
  const env = createMockPbEnv({
    curlHandler: (args) => {
      const outIdx = args.indexOf("-o");
      if (mode === "207" && outIdx >= 0 && args[outIdx + 1]) {
        fs.writeFileSync(args[outIdx + 1], propfindXml, "utf8");
        return "207";
      }
      return mode;
    },
  });
  try {
    const admin = makeAdmin(env.app);
    const member = makeMember(env.app);

    // Non-admin must be rejected with 403
    const { e: eMember, res: rMember } = env.makeEvent({ auth: member, body: {} });
    webdav.handleListWebdavBackups(eMember, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rMember.status, 403);

    const { e: eCfg } = env.makeEvent({
      auth: admin,
      body: {
        enabled: true,
        url: "https://pan.kiliter.cn:9527/dav/备份",
        username: "u",
        password: "p",
        remoteDir: "ktab",
        autoIntervalHours: 24,
        keepLocalCount: 5,
      },
    });
    webdav.handleSaveWebdavConfig(eCfg, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    // Normal 207 response
    const { e, res } = env.makeEvent({ auth: admin, body: {} });
    webdav.handleListWebdavBackups(e, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.backups.length, 2);
    assert.equal(res.body.backups[0].fileName, "ktab-sqlite-20261224-123000.zip");
    assert.equal(res.body.backups[0].sizeBytes, 204800);
    assert.equal(res.body.backups[0].isKtabBackup, true);
    assert.equal(res.body.backups[1].fileName, "ktab-sqlite-20261220-080000.zip");

    // Remote dir not created yet (404) -> ok: true with empty list
    mode = "404";
    const { e: e404, res: r404 } = env.makeEvent({ auth: admin, body: {} });
    webdav.handleListWebdavBackups(e404, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(r404.status, 200);
    assert.equal(r404.body.ok, true);
    assert.deepEqual(r404.body.backups, []);
  } finally {
    env.cleanup();
  }
});

test("main.pb.js registers onBackupCreate and onBackupRestore hooks excluding pb_data/ota from backup & restore", () => {
  let createHook = null;
  let restoreHook = null;
  loadGojaHook("main.pb.js", {
    routerUse() {},
    cronAdd() {},
    routerAdd() {},
    onBackupCreate(fn) {
      createHook = fn;
    },
    onBackupRestore(fn) {
      restoreHook = fn;
    },
    $apis: {
      requireAuth: () => ({ kind: "requireAuth" }),
      bodyLimit: (bytes) => ({ kind: "bodyLimit", bytes }),
    },
  });

  assert.equal(typeof createHook, "function");
  assert.equal(typeof restoreHook, "function");

  const createEvt = { exclude: ["backups"], nextCalled: false, next() { this.nextCalled = true; } };
  createHook(createEvt);
  assert.equal(createEvt.nextCalled, true);
  assert.equal(createEvt.exclude.includes("ota"), true);

  const restoreEvt = { exclude: ["backups"], nextCalled: false, next() { this.nextCalled = true; } };
  restoreHook(restoreEvt);
  assert.equal(restoreEvt.nextCalled, true);
  assert.equal(restoreEvt.exclude.includes("ota"), true);
});

test("POST webdav/restore downloads verified ZIP, creates pre-restore safety backup, calls app.restoreBackup, and blocks invalid/malicious files", () => {
  let downloadPayload = Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(512, 0x33)]);
  let downloadStatus = "200";
  let unzipOutput = "Archive: x.zip\n  24576  2026-12-24 01:00   data.db\n";
  const downloadUrls = [];

  const env = createMockPbEnv({
    curlHandler: (args) => {
      const outIdx = args.indexOf("-o");
      const url = args[args.length - 1];
      downloadUrls.push(url);
      if (outIdx >= 0 && args[outIdx + 1]) {
        fs.writeFileSync(args[outIdx + 1], downloadPayload);
      }
      return downloadStatus;
    },
    unzipHandler: () => unzipOutput,
  });

  try {
    const admin = makeAdmin(env.app);
    const { e: eCfg } = env.makeEvent({
      auth: admin,
      body: {
        enabled: true,
        url: "https://pan.kiliter.cn:9527/dav/备份",
        username: "u",
        password: "p",
        remoteDir: "ktab",
        autoIntervalHours: 24,
        keepLocalCount: 5,
      },
    });
    webdav.handleSaveWebdavConfig(eCfg, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    // 1. Path traversal / non-zip fileName must be rejected before network call
    const { e: eBadName, res: rBadName } = env.makeEvent({
      auth: admin,
      body: { fileName: "../evil.zip" },
    });
    webdav.handleRestoreWebdavBackup(eBadName, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rBadName.status, 400);
    assert.equal(downloadUrls.length, 0);

    // 2. Non-ZIP HTML error payload must be rejected by magic header check
    downloadPayload = Buffer.from("<html><body>502 Bad Gateway</body></html>", "utf8");
    const { e: eHtml, res: rHtml } = env.makeEvent({
      auth: admin,
      body: { fileName: "ktab-sqlite-20261224-123000.zip" },
    });
    webdav.handleRestoreWebdavBackup(eHtml, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rHtml.status, 400);
    assert.equal(env.restoreCalls.length, 0);

    // 3. Valid ZIP magic but missing top-level data.db (including nested pb_data/data.db) must be rejected
    downloadPayload = Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(512, 0x33)]);
    unzipOutput = "Archive: x.zip\n  24576  2026-12-24 01:00   pb_data/data.db\n";
    const { e: eNestedDb, res: rNestedDb } = env.makeEvent({
      auth: admin,
      body: { fileName: "nested-archive.zip" },
    });
    webdav.handleRestoreWebdavBackup(eNestedDb, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rNestedDb.status, 400);
    assert.match(rNestedDb.body.message, /data\.db/);
    assert.equal(env.restoreCalls.length, 0);

    // 4. Valid PocketBase SQLite backup ZIP succeeds, prunes old pre-restore zips, returns previousInstanceId & invokes app.restoreBackup
    const backupsDir = path.join(env.tmpDir, "backups");
    fs.mkdirSync(backupsDir, { recursive: true });
    for (const oldPre of [
      "ktab-pre-restore-20250101-010000.zip",
      "ktab-pre-restore-20250102-010000.zip",
    ]) {
      fs.writeFileSync(path.join(backupsDir, oldPre), "oldpre");
      fs.writeFileSync(path.join(backupsDir, oldPre + ".attrs"), "{}");
    }

    unzipOutput = "Archive: x.zip\n  24576  2026-12-24 01:00   data.db\n";
    const { e: eCfg2 } = env.makeEvent({
      auth: admin,
      body: {
        enabled: true,
        url: "https://pan.kiliter.cn:9527/dav/备份",
        username: "u",
        password: "p",
        remoteDir: "ktab",
        autoIntervalHours: 24,
        keepLocalCount: 2,
      },
    });
    webdav.handleSaveWebdavConfig(eCfg2, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    const { e: eOk, res: rOk } = env.makeEvent({
      auth: admin,
      body: { fileName: "ktab-sqlite-20261224-123000.zip" },
    });
    webdav.handleRestoreWebdavBackup(eOk, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rOk.status, 200);
    assert.equal(rOk.body.ok, true);
    assert.equal(rOk.body.restarting, true);
    assert.match(rOk.body.previousInstanceId, /^inst-\d+-\d+$/);
    assert.equal(rOk.body.fileName, "ktab-sqlite-20261224-123000.zip");
    assert.match(rOk.body.preRestoreBackup, /^ktab-pre-restore-\d{8}-\d{6}\.zip$/);
    assert.equal(env.restoreCalls.length, 1);
    assert.match(env.restoreCalls[0].name, /^ktab-webdav-restore-\d{8}-\d{6}\.zip$/);

    // Oldest pre-restore backup must be pruned according to keepLocalCount=2
    assert.equal(
      fs.existsSync(path.join(backupsDir, "ktab-pre-restore-20250101-010000.zip")),
      false
    );
    assert.equal(
      fs.existsSync(path.join(backupsDir, rOk.body.preRestoreBackup)),
      true
    );
    // Remote URL must be properly percent-encoded
    assert.equal(
      downloadUrls[downloadUrls.length - 1],
      "https://pan.kiliter.cn:9527/dav/%E5%A4%87%E4%BB%BD/ktab/ktab-sqlite-20261224-123000.zip"
    );
  } finally {
    env.cleanup();
  }
});
