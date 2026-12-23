import test from "node:test";
import assert from "node:assert/strict";
import { createMockPbEnv, loadGojaHook } from "./pbHarness.mjs";

const adminHooks = loadGojaHook("ktab_admin.js");
const totpHooks = loadGojaHook("ktab_totp.js");
const passkeyHooks = loadGojaHook("ktab_passkey.js");
const lib = loadGojaHook("ktab_lib.js");

test("System first-boot setup initializes admin once and permanently locks setup afterwards", () => {
  const env = createMockPbEnv();
  try {
    // Uninitialized
    const s1 = env.makeEvent();
    adminHooks.handleSystemStatus(s1.e, { app: env.app });
    assert.deepEqual(s1.res.body, { initialized: false, allowSelfRegister: false });

    // First-boot setup creates admin + default group
    const setup1 = env.makeEvent({
      body: { email: "boss@ktab.local", password: "strongpassword", name: "Boss" },
    });
    adminHooks.handleSystemSetup(setup1.e, { app: env.app, RecordCtor: env.RecordCtor });
    assert.equal(setup1.res.status, 200);
    assert.equal(setup1.res.body.initialized, true);
    assert.equal(setup1.res.body.record.role, "admin");
    assert.equal(env.tables.get("groups").length, 1);

    // Status now initialized
    const s2 = env.makeEvent();
    adminHooks.handleSystemStatus(s2.e, { app: env.app });
    assert.deepEqual(s2.res.body, { initialized: true, allowSelfRegister: false });

    // Second setup attempt permanently blocked (403)
    const setup2 = env.makeEvent({
      body: { email: "hacker@ktab.local", password: "strongpassword" },
    });
    adminHooks.handleSystemSetup(setup2.e, { app: env.app, RecordCtor: env.RecordCtor });
    assert.equal(setup2.res.status, 403);
  } finally {
    env.cleanup();
  }
});

test("Admin-only user management enforces role === admin, prevents duplicate email & self-deletion", () => {
  const env = createMockPbEnv();
  try {
    const setup = env.makeEvent({
      body: { email: "admin@ktab.local", password: "password123", name: "Admin" },
    });
    adminHooks.handleSystemSetup(setup.e, { app: env.app, RecordCtor: env.RecordCtor });
    const adminRec = env.tables.get("users")[0];

    // Admin creates a member
    const createMember = env.makeEvent({
      auth: adminRec,
      body: { email: "member@ktab.local", password: "password123", name: "Member", role: "member" },
    });
    adminHooks.handleAdminCreateUser(createMember.e, { app: env.app, RecordCtor: env.RecordCtor });
    assert.equal(createMember.res.status, 201);
    assert.equal(createMember.res.body.user.role, "member");

    const memberRec = env.tables.get("users").find((u) => u.getString("email") === "member@ktab.local");

    // Duplicate email -> 409
    const dup = env.makeEvent({
      auth: adminRec,
      body: { email: "member@ktab.local", password: "password123" },
    });
    adminHooks.handleAdminCreateUser(dup.e, { app: env.app, RecordCtor: env.RecordCtor });
    assert.equal(dup.res.status, 409);

    // Member cannot list or create users -> 403
    const memList = env.makeEvent({ auth: memberRec });
    adminHooks.handleAdminListUsers(memList.e, { app: env.app });
    assert.equal(memList.res.status, 403);

    // Admin cannot delete self -> 400
    const delSelf = env.makeEvent({ auth: adminRec, pathParams: { id: adminRec.id } });
    adminHooks.handleAdminDeleteUser(delSelf.e, { app: env.app });
    assert.equal(delSelf.res.status, 400);

    // Admin deletes member -> 200
    const delMember = env.makeEvent({ auth: adminRec, pathParams: { id: memberRec.id } });
    adminHooks.handleAdminDeleteUser(delMember.e, { app: env.app });
    assert.equal(delMember.res.status, 200);
    assert.equal(env.tables.get("users").length, 1);
  } finally {
    env.cleanup();
  }
});

test("TOTP setup, enroll, 2FA verification, and disable enforce valid RFC 6238 6-digit codes", () => {
  const env = createMockPbEnv();
  try {
    const setup = env.makeEvent({
      body: { email: "admin@ktab.local", password: "password123" },
    });
    adminHooks.handleSystemSetup(setup.e, { app: env.app, RecordCtor: env.RecordCtor });
    const userRec = env.tables.get("users")[0];

    const tSetup = env.makeEvent({ auth: userRec });
    totpHooks.handleTotpSetup(tSetup.e, {
      app: env.app,
      os: env.os,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
    });
    assert.equal(tSetup.res.status, 200);
    const secret = tSetup.res.body.secret;
    assert.ok(secret.length >= 16);

    const validCode = lib.generateTotpCode(secret, Date.now());
    assert.match(validCode, /^\d{6}$/);

    // Wrong code rejected
    const badEnroll = env.makeEvent({ auth: userRec, body: { code: "000000", mode: "enroll" } });
    totpHooks.handleTotpVerify(badEnroll.e, { app: env.app, lib });
    if (validCode !== "000000") {
      assert.equal(badEnroll.res.status, 400);
    }

    // Valid enroll enables totp_enabled
    const okEnroll = env.makeEvent({ auth: userRec, body: { code: validCode, mode: "enroll" } });
    totpHooks.handleTotpVerify(okEnroll.e, { app: env.app, lib });
    assert.equal(okEnroll.res.status, 200);
    assert.equal(userRec.getBool("totp_enabled"), true);

    // Disable without valid code fails (400)
    const badDisable = env.makeEvent({ auth: userRec, body: { code: "" } });
    totpHooks.handleTotpDisable(badDisable.e, { app: env.app, lib });
    assert.equal(badDisable.res.status, 400);

    // Disable with valid code succeeds
    const okDisable = env.makeEvent({ auth: userRec, body: { code: validCode } });
    totpHooks.handleTotpDisable(okDisable.e, { app: env.app, lib });
    assert.equal(okDisable.res.status, 200);
    assert.equal(userRec.getBool("totp_enabled"), false);
  } finally {
    env.cleanup();
  }
});

test("Passkey registration options strictly omit authenticatorAttachment for Bitwarden compatibility", () => {
  const env = createMockPbEnv();
  try {
    const setup = env.makeEvent({
      body: { email: "admin@ktab.local", password: "password123" },
    });
    adminHooks.handleSystemSetup(setup.e, { app: env.app, RecordCtor: env.RecordCtor });
    const userRec = env.tables.get("users")[0];

    const opt = env.makeEvent({
      auth: userRec,
      body: { mode: "register" },
      headers: { Origin: "http://localhost:5178", Host: "localhost:5178" },
    });
    passkeyHooks.handlePasskeyOptions(opt.e, {
      app: env.app,
      os: env.os,
      security: env.security,
      lib,
    });
    assert.equal(opt.res.status, 200);
    assert.equal("authenticatorAttachment" in opt.res.body.authenticatorSelection, false);
  } finally {
    env.cleanup();
  }
});

test("SSRF validator blocks localhost, LAN IPs, cloud metadata, and obfuscated integer/hex IPs", () => {
  const blocked = [
    "http://127.0.0.1:8090",
    "http://localhost:5178",
    "http://169.254.169.254/latest/meta-data/",
    "http://192.168.1.10:5000",
    "http://10.0.0.1",
    "http://2130706433/",
    "http://0x7f000001/",
    "http://nas.local/",
    "http://internal-nas/",
    "file:///etc/passwd",
  ];
  for (const url of blocked) {
    const check = lib.validateSafeUrl(url);
    assert.equal(check.ok, false, `Expected SSRF block for ${url}`);
  }
  const ok = lib.validateSafeUrl("https://github.com/pocketbase/pocketbase");
  assert.equal(ok.ok, true);
});
