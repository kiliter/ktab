import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchWebdavConfig,
  listWebdavBackups,
  probeServerInstanceId,
  restoreWebdavBackup,
  saveWebdavConfig,
  testWebdavConnection,
  triggerWebdavBackup,
} from "../src/auth/webdavClient.ts";

test("webdavClient normalizes server URL, sends Authorization token, and parses responses", async () => {
  const calls: Array<{ url: string; method: string; auth: string | null; body?: string }> = [];
  const origFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method: init?.method || "GET",
      auth: headers.get("Authorization"),
      body: typeof init?.body === "string" ? init.body : undefined,
    });

    if (url.endsWith("/api/ktab/admin/webdav/config") && (init?.method || "GET") === "GET") {
      return new Response(
        JSON.stringify({
          enabled: true,
          url: "https://pan.example.com/dav/备份",
          username: "u@example.com",
          hasPassword: true,
          remoteDir: "ktab",
          autoIntervalHours: 24,
          keepLocalCount: 5,
          lastBackupAt: "",
          lastBackupAtMs: 0,
          lastBackupFile: "",
          lastBackupSize: 0,
          lastStatus: "idle",
          lastMessage: "",
          history: [],
          dbSizeBytes: 286720,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.endsWith("/api/ktab/admin/webdav/config") && init?.method === "POST") {
      return new Response(
        JSON.stringify({
          saved: true,
          message: "WebDAV SQLite 备份配置已保存",
          config: { enabled: true, url: "https://pan.example.com/dav/备份", history: [], dbSizeBytes: 286720 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.endsWith("/api/ktab/admin/webdav/test")) {
      return new Response(
        JSON.stringify({ ok: true, httpCode: 207, message: "WebDAV 连接成功" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.endsWith("/api/ktab/admin/webdav/backup")) {
      return new Response(
        JSON.stringify({
          ok: true,
          fileName: "ktab-sqlite-20261224-010000.zip",
          sizeBytes: 286664,
          message: "SQLite 备份已上传至 WebDAV（HTTP 201）",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
  }) as typeof fetch;

  try {
    const cfg = await fetchWebdavConfig("http://localhost:5178///", "jwt_admin");
    assert.equal(cfg.dbSizeBytes, 286720);
    assert.equal(calls[0].url, "http://localhost:5178/api/ktab/admin/webdav/config");
    assert.equal(calls[0].auth, "jwt_admin");

    const saved = await saveWebdavConfig("http://localhost:5178", "jwt_admin", {
      enabled: true,
      url: "https://pan.example.com/dav/备份",
      username: "u@example.com",
      remoteDir: "ktab",
      autoIntervalHours: 24,
      keepLocalCount: 5,
    });
    assert.equal(saved.message, "WebDAV SQLite 备份配置已保存");

    const tested = await testWebdavConnection("http://localhost:5178", "jwt_admin", {
      url: "https://pan.example.com/dav/备份",
      username: "u@example.com",
    });
    assert.equal(tested.ok, true);
    assert.equal(tested.httpCode, 207);

    const backed = await triggerWebdavBackup("http://localhost:5178", "jwt_admin");
    assert.equal(backed.ok, true);
    assert.equal(backed.sizeBytes, 286664);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("webdavClient lists remote backups, restores with execve disconnect tolerance, and probes process instanceId", async () => {
  const origFetch = globalThis.fetch;
  let restoreBehavior: "ok" | "disconnect" | "error" = "ok";

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.endsWith("/api/ktab/admin/webdav/backups")) {
      return new Response(
        JSON.stringify({
          ok: true,
          httpCode: 207,
          remoteDir: "ktab",
          backups: [
            {
              fileName: "ktab-sqlite-20261224-123000.zip",
              sizeBytes: 204800,
              lastModified: "2026-12-24T12:30:00.000Z",
              lastModifiedMs: 1798115400000,
              isKtabBackup: true,
            },
          ],
          message: "已从 WebDAV 读取到 1 份备份",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.endsWith("/api/ktab/admin/webdav/restore")) {
      if (restoreBehavior === "disconnect") {
        throw new TypeError("Failed to fetch");
      }
      if (restoreBehavior === "error") {
        return new Response(
          JSON.stringify({ ok: false, message: "该 ZIP 压缩包顶层未检测到 PocketBase data.db" }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          fileName: "ktab-sqlite-20261224-123000.zip",
          restoredSizeBytes: 204800,
          preRestoreBackup: "ktab-pre-restore-20261225-174000.zip",
          previousInstanceId: "inst-1000-1",
          restarting: true,
          message: "已从 WebDAV 恢复备份，服务正在重启生效",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.endsWith("/api/ktab/system/status")) {
      return new Response(
        JSON.stringify({ initialized: true, allowSelfRegister: false, instanceId: "inst-1000-2" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
  }) as typeof fetch;

  try {
    const listed = await listWebdavBackups("http://localhost:5178", "jwt_admin");
    assert.equal(listed.ok, true);
    assert.equal(listed.backups.length, 1);
    assert.equal(listed.backups[0].fileName, "ktab-sqlite-20261224-123000.zip");

    // 1. Standard 200 restore response includes previousInstanceId
    const restored = await restoreWebdavBackup("http://localhost:5178", "jwt_admin", {
      fileName: "ktab-sqlite-20261224-123000.zip",
    });
    assert.equal(restored.ok, true);
    assert.equal(restored.restarting, true);
    assert.equal(restored.networkDisconnected, false);
    assert.equal(restored.previousInstanceId, "inst-1000-1");
    assert.equal(restored.preRestoreBackup, "ktab-pre-restore-20261225-174000.zip");

    // 2. Network disconnect during PocketBase execve restart flags networkDisconnected for strict instanceId rotation verification
    restoreBehavior = "disconnect";
    const disconnected = await restoreWebdavBackup("http://localhost:5178", "jwt_admin", {
      fileName: "ktab-sqlite-20261224-123000.zip",
    });
    assert.equal(disconnected.ok, true);
    assert.equal(disconnected.restarting, true);
    assert.equal(disconnected.networkDisconnected, true);

    // 3. Explicit 400 validation error throws server message
    restoreBehavior = "error";
    await assert.rejects(
      () =>
        restoreWebdavBackup("http://localhost:5178", "jwt_admin", {
          fileName: "bad.zip",
        }),
      /data\.db/
    );

    // 4. Process instanceId probe returns rotated instanceId
    assert.equal(await probeServerInstanceId("http://localhost:5178"), "inst-1000-2");
  } finally {
    globalThis.fetch = origFetch;
  }
});
