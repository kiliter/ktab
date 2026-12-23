import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchWebdavConfig,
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
