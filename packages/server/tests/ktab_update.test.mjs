import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { packDirectoryToTarGz } from "../../../scripts/pack-ota-release.mjs";
import { createMockPbEnv, loadGojaHook, MockRecord } from "./pbHarness.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENTRYPOINT_SH = path.resolve(__dirname, "../entrypoint.sh");
const SANDBOX_TMP = fs.existsSync("/tmp") ? "/tmp" : os.tmpdir();
const updater = loadGojaHook("ktab_update.js");

function makeAdmin(app, id = "admin_ota") {
  const rec = new MockRecord(app.findCollectionByNameOrId("users"), {
    id,
    email: "admin@ktab.local",
    name: "Admin",
    role: "admin",
  });
  app.save(rec);
  return rec;
}

function makeMember(app, id = "member_ota") {
  const rec = new MockRecord(app.findCollectionByNameOrId("users"), {
    id,
    email: "member@ktab.local",
    name: "Member",
    role: "member",
  });
  app.save(rec);
  return rec;
}

function getCurlOpt(args, flag) {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : "";
}

function buildTestOtaTarball(workDir, version, { injectSlip = false } = {}) {
  const stage = path.join(workDir, `stage-${version}`);
  fs.mkdirSync(path.join(stage, "pb_public"), { recursive: true });
  fs.mkdirSync(path.join(stage, "pb_hooks"), { recursive: true });
  fs.mkdirSync(path.join(stage, "pb_migrations"), { recursive: true });
  fs.writeFileSync(
    path.join(stage, "version.json"),
    JSON.stringify({ version, builtAt: "2026-12-24T16:00:00Z", commit: "deadbeef" })
  );
  fs.writeFileSync(
    path.join(stage, "pb_public/index.html"),
    `<!doctype html><title>ktab v${version}</title>`
  );
  fs.writeFileSync(path.join(stage, "pb_hooks/main.pb.js"), "// hook");
  fs.writeFileSync(path.join(stage, "pb_migrations/1700000001_init.js"), "// mig");

  const tarPath = path.join(workDir, `ktab-ota-v${version}.tar.gz`);
  let bytes;
  if (injectSlip) {
    // 构造一个带 "../evil.txt" 路径穿越条目的恶意 USTAR tar.gz 以验证 Tar-Slip 安全拦截
    const hdr = Buffer.alloc(512, 0);
    hdr.write("../evil.txt", 0, 11, "utf8");
    hdr.write("0000644\0", 100, 8, "ascii");
    hdr.write("0000000\0", 108, 8, "ascii");
    hdr.write("0000000\0", 116, 8, "ascii");
    hdr.write("00000000003\0", 124, 12, "ascii");
    hdr.write("00000000000\0", 136, 12, "ascii");
    hdr.fill(0x20, 148, 156);
    hdr[156] = 0x30;
    hdr.write("ustar\0", 257, 6, "ascii");
    hdr.write("00", 263, 2, "ascii");
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += hdr[i];
    hdr.write(sum.toString(8).padStart(6, "0"), 148, 6, "ascii");
    hdr[154] = 0;
    hdr[155] = 0x20;
    const body = Buffer.alloc(512, 0);
    body.write("pwn", 0, 3, "utf8");
    bytes = zlib.gzipSync(Buffer.concat([hdr, body, Buffer.alloc(1024, 0)]));
    fs.writeFileSync(tarPath, bytes);
  } else {
    bytes = packDirectoryToTarGz(stage, [
      "version.json",
      "pb_public",
      "pb_hooks",
      "pb_migrations",
    ]);
    fs.writeFileSync(tarPath, bytes);
  }
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  return { tarPath, bytes, sha256 };
}

test("Update routes enforce 401 unauthenticated and 403 non-admin access control", () => {
  const env = createMockPbEnv();
  try {
    const member = makeMember(env.app);
    const { e: e1, res: r1 } = env.makeEvent({ auth: null });
    updater.handleGetUpdateStatus(e1, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(r1.status, 401);

    const { e: e2, res: r2 } = env.makeEvent({ auth: member });
    updater.handleGetUpdateStatus(e2, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(r2.status, 403);
  } finally {
    env.cleanup();
  }
});

test("SemVer 2.0.0 comparator orders multi-digit patches and prereleases accurately", () => {
  assert.equal(updater.compareSemver("1.2.10", "1.2.8"), 1);
  assert.equal(updater.compareSemver("v1.2.8", "1.2.8"), 0);
  assert.equal(updater.compareSemver("1.3.0", "1.3.0-beta.2"), 1);
  assert.equal(updater.compareSemver("1.3.0-beta.10", "1.3.0-beta.2"), 1);
  assert.equal(updater.compareSemver("1.2.7", "1.2.8"), -1);
});

test("Update config blocks SSRF proxies, defaults to kiliter/ktab, and protects hidden github_token", () => {
  const env = createMockPbEnv();
  try {
    const admin = makeAdmin(env.app);

    // 1. Reject internal/loopback SSRF proxy URL
    const { e: eBad, res: rBad } = env.makeEvent({
      auth: admin,
      body: {
        repo: "kiliter/ktab",
        githubProxy: "http://127.0.0.1:8090",
      },
    });
    updater.handleSaveUpdateConfig(eBad, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rBad.status, 400);

    // 2. Save valid proxy & token -> response never leaks plain token
    const { e: eOk, res: rOk } = env.makeEvent({
      auth: admin,
      body: {
        repo: "kiliter/ktab",
        channel: "stable",
        autoCheck: true,
        githubProxy: "https://ghfast.top/",
        githubToken: "ghp_super_secret_token",
      },
    });
    updater.handleSaveUpdateConfig(eOk, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rOk.status, 200);
    assert.equal(rOk.body.status.config.repo, "kiliter/ktab");
    assert.equal(rOk.body.status.config.githubProxy, "https://ghfast.top");
    assert.equal(rOk.body.status.config.hasGithubToken, true);
    assert.equal("githubToken" in rOk.body.status.config, false);

    // 3. Omit token on subsequent save -> keeps existing token; clearGithubToken clears it
    const { e: eKeep, res: rKeep } = env.makeEvent({
      auth: admin,
      body: { repo: "kiliter/ktab", githubProxy: "https://ghfast.top" },
    });
    updater.handleSaveUpdateConfig(eKeep, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rKeep.body.status.config.hasGithubToken, true);

    const { e: eClr, res: rClr } = env.makeEvent({
      auth: admin,
      body: { repo: "kiliter/ktab", clearGithubToken: true },
    });
    updater.handleSaveUpdateConfig(eClr, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rClr.body.status.config.hasGithubToken, false);
  } finally {
    env.cleanup();
  }
});

test("Release check falls back to GITHUB_PROXY /releases/latest redirect when api.github.com is rate-limited (403)", () => {
  const expectedSha = "a".repeat(64);
  const env = createMockPbEnv({
    envOverrides: {
      KTAB_SUPERVISED: "1",
      KTAB_ACTIVE_VERSION: "1.2.8",
      KTAB_GITHUB_PROXY: "https://ghfast.top",
    },
    curlHandler(args) {
      const url = args[args.length - 1];
      const hdrFile = getCurlOpt(args, "-D");
      const outFile = getCurlOpt(args, "-o");

      if (url.includes("api.github.com")) {
        fs.writeFileSync(hdrFile, "HTTP/1.1 403 Forbidden\r\n\r\n");
        fs.writeFileSync(outFile, JSON.stringify({ message: "API rate limit exceeded" }));
        return "403";
      }
      if (url === "https://ghfast.top/https://github.com/kiliter/ktab/releases/latest") {
        fs.writeFileSync(
          hdrFile,
          "HTTP/1.1 302 Found\r\nLocation: https://github.com/kiliter/ktab/releases/tag/v1.3.0\r\n\r\n"
        );
        fs.writeFileSync(outFile, "");
        return "302";
      }
      if (url.endsWith("ktab-ota-v1.3.0.tar.gz.sha256")) {
        fs.writeFileSync(hdrFile, "HTTP/1.1 200 OK\r\n\r\n");
        fs.writeFileSync(outFile, `${expectedSha}  ktab-ota-v1.3.0.tar.gz\n`);
        return "200";
      }
      throw new Error(`Unexpected curl URL: ${url}`);
    },
  });

  try {
    const admin = makeAdmin(env.app);
    const { e, res } = env.makeEvent({ auth: admin, body: {} });
    updater.handleCheckUpdate(e, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    assert.equal(res.status, 200);
    assert.equal(res.body.hasUpdate, true);
    assert.equal(res.body.status.latest.version, "1.3.0");
    assert.equal(res.body.status.latest.sha256, expectedSha);
  } finally {
    env.cleanup();
  }
});

test("Apply & Rollback verify SHA-256, block Tar-Slip, strip Authorization on CDN redirect, create SQLite backup, and trigger detached supervisor restart", () => {
  const pkgWorkDir = fs.mkdtempSync(path.join(SANDBOX_TMP, "ktab-ota-pkg-"));
  const validPkg = buildTestOtaTarball(pkgWorkDir, "1.2.9");
  const evilPkg = buildTestOtaTarball(pkgWorkDir, "1.2.9-evil", { injectSlip: true });

  let serveCorruptedBytes = false;
  let serveSlipArchive = false;
  const seenCdnAuthHeaders = [];

  const env = createMockPbEnv({
    envOverrides: {
      KTAB_SUPERVISED: "1",
      KTAB_BOOT_ID: "boot-initial-128",
      KTAB_ACTIVE_VERSION: "1.2.8",
      KTAB_IMAGE_VERSION: "1.2.8",
    },
    curlHandler(args) {
      const url = args[args.length - 1];
      const hdrFile = getCurlOpt(args, "-D");
      const outFile = getCurlOpt(args, "-o");

      if (url.includes("api.github.com/repos/kiliter/ktab/releases")) {
        const currentSha = serveSlipArchive ? evilPkg.sha256 : validPkg.sha256;
        fs.writeFileSync(hdrFile, "HTTP/1.1 200 OK\r\n\r\n");
        fs.writeFileSync(
          outFile,
          JSON.stringify([
            {
              tag_name: "v1.2.9",
              draft: false,
              prerelease: false,
              published_at: "2026-12-24T16:00:00Z",
              body: "### Features\n- Online OTA update",
              html_url: "https://github.com/kiliter/ktab/releases/tag/v1.2.9",
              assets: [
                {
                  name: "ktab-ota-v1.2.9.tar.gz",
                  size: validPkg.bytes.length,
                  digest: `sha256:${currentSha}`,
                  browser_download_url:
                    "https://github.com/kiliter/ktab/releases/download/v1.2.9/ktab-ota-v1.2.9.tar.gz",
                },
              ],
            },
          ])
        );
        return "200";
      }

      if (url.endsWith("/releases/download/v1.2.9/ktab-ota-v1.2.9.tar.gz")) {
        // Simulate GitHub 302 redirect to objects.githubusercontent.com
        fs.writeFileSync(
          hdrFile,
          "HTTP/1.1 302 Found\r\nLocation: https://objects.githubusercontent.com/release-asset-129.tar.gz\r\n\r\n"
        );
        fs.writeFileSync(outFile, "");
        return "302";
      }

      if (url === "https://objects.githubusercontent.com/release-asset-129.tar.gz") {
        // Ensure GitHub Bearer Token is NEVER leaked to third-party CDN/S3 on redirect!
        const hasAuth = args.some((a) => /^Authorization:/i.test(a));
        seenCdnAuthHeaders.push(hasAuth);
        fs.writeFileSync(hdrFile, "HTTP/1.1 200 OK\r\n\r\n");
        if (serveCorruptedBytes) {
          fs.writeFileSync(outFile, Buffer.from("corrupted-payload"));
        } else if (serveSlipArchive) {
          fs.writeFileSync(outFile, evilPkg.bytes);
        } else {
          fs.writeFileSync(outFile, validPkg.bytes);
        }
        return "200";
      }

      throw new Error(`Unexpected curl URL: ${url}`);
    },
  });

  try {
    const admin = makeAdmin(env.app);
    fs.mkdirSync(path.join(env.tmpDir, "ota"), { recursive: true });
    fs.writeFileSync(path.join(env.tmpDir, "ota/pb.pid"), "54321\n");

    // Save GitHub token to verify it is stripped on 302 redirect to objects.githubusercontent.com
    const { e: eCfg } = env.makeEvent({
      auth: admin,
      body: { repo: "kiliter/ktab", githubToken: "ghp_test_token_123" },
    });
    updater.handleSaveUpdateConfig(eCfg, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });

    // Case A: SHA-256 mismatch MUST fail cleanly and not write pending.json
    serveCorruptedBytes = true;
    const { e: eBadSha, res: rBadSha } = env.makeEvent({ auth: admin, body: { refresh: true } });
    updater.handleApplyUpdate(eBadSha, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rBadSha.status, 400);
    assert.match(rBadSha.body.message, /SHA-256/);
    assert.equal(fs.existsSync(path.join(env.tmpDir, "ota/pending.json")), false);

    // Case B: Tar-Slip archive MUST be blocked before extraction
    serveCorruptedBytes = false;
    serveSlipArchive = true;
    const { e: eSlip, res: rSlip } = env.makeEvent({ auth: admin, body: { refresh: true } });
    updater.handleApplyUpdate(eSlip, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rSlip.status, 400);
    assert.match(rSlip.body.message, /安全拦截/);
    assert.equal(fs.existsSync(path.join(env.tmpDir, "ota/pending.json")), false);

    // Case C: Valid OTA package passes SHA-256, extracts to ota/releases/1.2.9, creates SQLite backup, and spawns detached restart
    serveSlipArchive = false;
    const { e: eOk, res: rOk } = env.makeEvent({ auth: admin, body: { refresh: true } });
    updater.handleApplyUpdate(eOk, { app: env.app, os: env.os, RecordCtor: env.RecordCtor });
    assert.equal(rOk.status, 200);
    assert.equal(rOk.body.restarting, true);
    assert.equal(rOk.body.previousBootId, "boot-initial-128");
    assert.equal(rOk.body.targetVersion, "1.2.9");
    assert.match(rOk.body.backupFile, /^ktab-pre-update-v1\.2\.9-\d{8}-\d{6}\.zip$/);

    // Verify 0 auth headers leaked to objects.githubusercontent.com
    assert.ok(seenCdnAuthHeaders.length >= 3);
    assert.equal(seenCdnAuthHeaders.some(Boolean), false);

    // Verify extracted release files & pending.json & detached kill -TERM 54321
    assert.equal(
      fs.existsSync(path.join(env.tmpDir, "ota/releases/1.2.9/pb_public/index.html")),
      true
    );
    const pending = JSON.parse(
      fs.readFileSync(path.join(env.tmpDir, "ota/pending.json"), "utf8")
    );
    assert.equal(pending.targetVersion, "1.2.9");
    assert.equal(pending.previousVersion, "1.2.8");
    assert.equal(env.startedCmds.length, 1);
    assert.equal(env.startedCmds[0].bin, "sh");
    assert.match(env.startedCmds[0].args[1], /kill -TERM 54321/);

    // Case D: Simulate supervisor switched to 1.2.9 -> test Rollback back to 1.2.8
    fs.writeFileSync(
      path.join(env.tmpDir, "ota/state.json"),
      JSON.stringify({
        activeVersion: "1.2.9",
        previousVersion: "1.2.8",
        baseImageVersion: "1.2.8",
        source: "ota",
        lastResult: "ok",
      })
    );
    const envAfter = createMockPbEnv({
      envOverrides: {
        KTAB_SUPERVISED: "1",
        KTAB_BOOT_ID: "boot-new-129",
        KTAB_ACTIVE_VERSION: "1.2.9",
        KTAB_IMAGE_VERSION: "1.2.8",
      },
    });
    try {
      const admin2 = makeAdmin(envAfter.app);
      fs.cpSync(path.join(env.tmpDir, "ota"), path.join(envAfter.tmpDir, "ota"), {
        recursive: true,
      });
      const { e: eRb, res: rRb } = envAfter.makeEvent({ auth: admin2, body: {} });
      updater.handleRollbackUpdate(eRb, {
        app: envAfter.app,
        os: envAfter.os,
        RecordCtor: envAfter.RecordCtor,
      });
      assert.equal(rRb.status, 200);
      assert.equal(rRb.body.targetVersion, "1.2.8");
      const rbPending = JSON.parse(
        fs.readFileSync(path.join(envAfter.tmpDir, "ota/pending.json"), "utf8")
      );
      assert.equal(rbPending.targetVersion, "1.2.8");
      assert.equal(rbPending.previousVersion, "1.2.9");
    } finally {
      envAfter.cleanup();
    }
  } finally {
    env.cleanup();
    fs.rmSync(pkgWorkDir, { recursive: true, force: true });
  }
});

test("entrypoint.sh supervisor executes live hot-upgrade, auto-rollbacks crashing release, and shuts down cleanly on SIGTERM", async () => {
  const sandbox = fs.mkdtempSync(path.join(SANDBOX_TMP, "ktab-entrypoint-live-"));
  const defaultsDir = path.join(sandbox, "defaults");
  const dataDir = path.join(sandbox, "pb_data");
  const otaDir = path.join(dataDir, "ota");
  const mockPbBin = path.join(sandbox, "mock-pocketbase.sh");
  const bootLogPath = path.join(sandbox, "boots.log");
  const healthFilePath = path.join(sandbox, "health.json");

  function seedReleaseDir(dir, ver) {
    fs.mkdirSync(path.join(dir, "pb_public"), { recursive: true });
    fs.mkdirSync(path.join(dir, "pb_hooks"), { recursive: true });
    fs.mkdirSync(path.join(dir, "pb_migrations"), { recursive: true });
    fs.writeFileSync(path.join(dir, "version.json"), JSON.stringify({ version: ver }));
    fs.writeFileSync(path.join(dir, "pb_public/index.html"), `v${ver}`);
    fs.writeFileSync(path.join(dir, "pb_hooks/main.pb.js"), "// hook");
  }

  seedReleaseDir(defaultsDir, "1.2.8");
  seedReleaseDir(path.join(otaDir, "releases/1.2.9"), "1.2.9");
  seedReleaseDir(path.join(otaDir, "releases/1.3.0-broken"), "1.3.0-broken");

  // Mock PocketBase binary: logs KTAB_ACTIVE_VERSION; crashes & removes health file on 1.3.0-broken; otherwise writes health.json and stays alive until SIGTERM
  fs.writeFileSync(
    mockPbBin,
    `#!/bin/sh
echo "\${KTAB_ACTIVE_VERSION}|\${KTAB_ACTIVE_SOURCE}|\${KTAB_BOOT_ID}" >> "${bootLogPath}"
if [ "\${KTAB_ACTIVE_VERSION}" = "1.3.0-broken" ]; then
  rm -f "${healthFilePath}"
  exit 1
fi
echo '{"code":200}' > "${healthFilePath}"
trap 'rm -f "${healthFilePath}"; exit 0' TERM INT
while true; do
  sleep 0.1
done
`,
    { mode: 0o755 }
  );

  const waitFor = async (predicate, timeoutMs = 6000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (predicate()) return;
      await new Promise((r) => setTimeout(r, 60));
    }
    throw new Error("Timed out waiting for supervisor condition");
  };

  const readBoots = () =>
    fs.existsSync(bootLogPath)
      ? fs.readFileSync(bootLogPath, "utf8").trim().split("\n").filter(Boolean)
      : [];

  const sup = spawn("/bin/sh", [ENTRYPOINT_SH, "serve"], {
    env: {
      ...process.env,
      KTAB_PB_BIN: mockPbBin,
      KTAB_DEFAULTS_DIR: defaultsDir,
      KTAB_DATA_DIR: dataDir,
      KTAB_HEALTH_URL: `file://${healthFilePath}`,
      KTAB_HEALTH_RETRIES: "4",
      KTAB_HEALTH_INTERVAL_SEC: "0.1",
    },
    stdio: "ignore",
  });

  try {
    // 1. Initial boot on defaults v1.2.8
    await waitFor(() => readBoots().length >= 1 && fs.existsSync(path.join(otaDir, "pb.pid")));
    assert.ok(readBoots()[0].startsWith("1.2.8|image|"));

    // 2. Trigger in-place hot-upgrade to v1.2.9
    fs.writeFileSync(
      path.join(otaDir, "pending.json"),
      JSON.stringify({ targetVersion: "1.2.9", previousVersion: "1.2.8", backupFile: "b1.zip" })
    );
    const pid1 = Number(fs.readFileSync(path.join(otaDir, "pb.pid"), "utf8").trim());
    process.kill(pid1, "SIGTERM");

    await waitFor(() => {
      if (!fs.existsSync(path.join(otaDir, "state.json"))) return false;
      const st = JSON.parse(fs.readFileSync(path.join(otaDir, "state.json"), "utf8"));
      return st.activeVersion === "1.2.9" && st.lastResult === "ok";
    });
    assert.equal(fs.existsSync(path.join(otaDir, "pending.json")), false);
    assert.ok(readBoots()[1].startsWith("1.2.9|ota|"));

    // 3. Trigger broken upgrade to 1.3.0-broken -> supervisor must auto-rollback to 1.2.9!
    await waitFor(() => fs.existsSync(path.join(otaDir, "pb.pid")));
    fs.writeFileSync(
      path.join(otaDir, "pending.json"),
      JSON.stringify({
        targetVersion: "1.3.0-broken",
        previousVersion: "1.2.9",
        backupFile: "b2.zip",
      })
    );
    const pid2 = Number(fs.readFileSync(path.join(otaDir, "pb.pid"), "utf8").trim());
    process.kill(pid2, "SIGTERM");

    await waitFor(() => {
      const st = JSON.parse(fs.readFileSync(path.join(otaDir, "state.json"), "utf8"));
      return st.lastResult === "rolled_back" && st.activeVersion === "1.2.9";
    });
    await waitFor(() => readBoots().length >= 4);
    assert.ok(readBoots()[2].startsWith("1.3.0-broken|ota|"));
    assert.ok(readBoots()[3].startsWith("1.2.9|ota|"));

    // 4. Send SIGTERM to supervisor -> graceful exit 0
    sup.kill("SIGTERM");
    const exitCode = await new Promise((resolve) => sup.on("exit", resolve));
    assert.equal(exitCode, 0);
  } finally {
    try {
      sup.kill("SIGKILL");
    } catch {}
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});
