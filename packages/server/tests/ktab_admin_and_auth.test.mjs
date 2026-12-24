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

test("Passkey multi-origin & loopback compatibility: 5178 + 8090 share localhost RP ID while blocking unauthorized origins", () => {
  // Case 1: Local dev .env (even with legacy 127.0.0.1 entries) allows both http://localhost:5178 and http://localhost:8090
  const envLocal = createMockPbEnv({
    envOverrides: {
      PB_PORT: "8090",
      KTAB_RP_ID: "localhost",
      KTAB_RP_ORIGINS: "http://localhost:5178,http://127.0.0.1:8090",
    },
  });
  try {
    const setup = envLocal.makeEvent({
      body: { email: "admin@ktab.local", password: "password123" },
    });
    adminHooks.handleSystemSetup(setup.e, {
      app: envLocal.app,
      RecordCtor: envLocal.RecordCtor,
    });

    const allowedLocal = passkeyHooks.buildAllowedOrigins(envLocal.os, lib);
    assert.ok(allowedLocal.includes("http://localhost:5178"));
    assert.ok(allowedLocal.includes("http://localhost:8090"));

    // Login options requested from http://localhost:8090 issues rpId="localhost" and verifies cleanly
    const loginOpt = envLocal.makeEvent({
      body: { mode: "login", email: "admin@ktab.local" },
      headers: { Origin: "http://localhost:8090", Host: "localhost:8090" },
    });
    passkeyHooks.handlePasskeyOptions(loginOpt.e, {
      app: envLocal.app,
      os: envLocal.os,
      security: envLocal.security,
      lib,
    });
    assert.equal(loginOpt.res.status, 200);
    assert.equal(loginOpt.res.body.rpId, "localhost");

    const clientDataB64 = lib.base64UrlEncodeUtf8(
      JSON.stringify({
        type: "webauthn.get",
        challenge: loginOpt.res.body.challenge,
        origin: "http://localhost:8090",
      })
    );
    const verified = passkeyHooks.verifyClientDataChallengeAndOrigin({
      body: { challengeToken: loginOpt.res.body.challengeToken },
      response: { clientDataJSON: clientDataB64 },
      expectedType: "webauthn.get",
      expectedMode: "login",
      expectedUserId: undefined,
      ctx: {
        app: envLocal.app,
        os: envLocal.os,
        security: envLocal.security,
        lib,
      },
    });
    assert.equal(verified.ok, true);
  } finally {
    envLocal.cleanup();
  }

  // Case 2: Mixed production + local dev whitelist dynamically issues rpId="localhost" for localhost and blocks evil origin
  const envMixed = createMockPbEnv({
    envOverrides: {
      KTAB_APP_URL: "https://tab.example.com/",
      KTAB_RP_ID: "tab.example.com",
      KTAB_RP_ORIGINS: "https://tab.example.com,http://localhost:5178",
    },
  });
  try {
    const prodEvent = envMixed.makeEvent({
      headers: { Origin: "https://tab.example.com", Host: "tab.example.com" },
    });
    assert.equal(
      passkeyHooks.resolveRpId(prodEvent.e, envMixed.os, lib),
      "tab.example.com"
    );

    const local8090Event = envMixed.makeEvent({
      headers: { Origin: "http://localhost:8090", Host: "localhost:8090" },
    });
    assert.equal(
      passkeyHooks.resolveRpId(local8090Event.e, envMixed.os, lib),
      "localhost"
    );

    // Pure production config without localhost must NOT leak localhost into allowedOrigins
    const envProdOnly = createMockPbEnv({
      envOverrides: {
        KTAB_APP_URL: "https://tab.example.com",
        KTAB_RP_ID: "tab.example.com",
        KTAB_RP_ORIGINS: "https://tab.example.com",
      },
    });
    try {
      const prodAllowed = passkeyHooks.buildAllowedOrigins(envProdOnly.os, lib);
      assert.deepEqual([...prodAllowed], ["https://tab.example.com"]);

      const optProd = envProdOnly.makeEvent({
        body: { mode: "login" },
        headers: { Origin: "https://tab.example.com", Host: "tab.example.com" },
      });
      passkeyHooks.handlePasskeyOptions(optProd.e, {
        app: envProdOnly.app,
        os: envProdOnly.os,
        security: envProdOnly.security,
        lib,
      });
      const evilClientData = lib.base64UrlEncodeUtf8(
        JSON.stringify({
          type: "webauthn.get",
          challenge: optProd.res.body.challenge,
          origin: "http://localhost:8090",
        })
      );
      const blocked = passkeyHooks.verifyClientDataChallengeAndOrigin({
        body: { challengeToken: optProd.res.body.challengeToken },
        response: { clientDataJSON: evilClientData },
        expectedType: "webauthn.get",
        expectedMode: "login",
        expectedUserId: undefined,
        ctx: {
          app: envProdOnly.app,
          os: envProdOnly.os,
          security: envProdOnly.security,
          lib,
        },
      });
      assert.equal(blocked.ok, false);
      assert.equal(blocked.status, 403);
    } finally {
      envProdOnly.cleanup();
    }
  } finally {
    envMixed.cleanup();
  }

  // Case 3: Default zero-config auto-adapt mode (KTAB_RP_ID="" and KTAB_RP_ORIGINS="")
  // seamlessly adapts to localhost:5178, localhost:8090, and multiple Lucky HTTPS domains while locking exact challenge origin
  const envAuto = createMockPbEnv({
    envOverrides: {
      KTAB_APP_URL: "",
      KTAB_RP_ID: "",
      KTAB_RP_ORIGINS: "",
    },
  });
  try {
    for (const originUrl of [
      "http://localhost:5178",
      "http://localhost:8090",
      "https://tab.lucky-a.com",
      "https://tab.lucky-b.com:8443",
    ]) {
      const parsed = lib.parseHttpUrl(originUrl);
      const optEvt = envAuto.makeEvent({
        body: { mode: "login" },
        headers: { Origin: originUrl, Host: "127.0.0.1:8090" },
      });
      passkeyHooks.handlePasskeyOptions(optEvt.e, {
        app: envAuto.app,
        os: envAuto.os,
        security: envAuto.security,
        lib,
      });
      assert.equal(optEvt.res.status, 200);
      assert.equal(optEvt.res.body.rpId, parsed.hostname);

      const okClientData = lib.base64UrlEncodeUtf8(
        JSON.stringify({
          type: "webauthn.get",
          challenge: optEvt.res.body.challenge,
          origin: originUrl,
        })
      );
      const okVerify = passkeyHooks.verifyClientDataChallengeAndOrigin({
        body: { challengeToken: optEvt.res.body.challengeToken },
        response: { clientDataJSON: okClientData },
        expectedType: "webauthn.get",
        expectedMode: "login",
        expectedUserId: undefined,
        ctx: {
          app: envAuto.app,
          os: envAuto.os,
          security: envAuto.security,
          lib,
        },
      });
      assert.equal(okVerify.ok, true, `Auto-adapt should accept ${originUrl}`);
    }

    // Cross-port challenge misuse in auto-adapt mode is rejected by locked tokenPayload.o
    const opt5178 = envAuto.makeEvent({
      body: { mode: "login" },
      headers: { Origin: "http://localhost:5178", Host: "127.0.0.1:8090" },
    });
    passkeyHooks.handlePasskeyOptions(opt5178.e, {
      app: envAuto.app,
      os: envAuto.os,
      security: envAuto.security,
      lib,
    });
    const wrongPortClientData = lib.base64UrlEncodeUtf8(
      JSON.stringify({
        type: "webauthn.get",
        challenge: opt5178.res.body.challenge,
        origin: "http://localhost:9999",
      })
    );
    const crossPortBlocked = passkeyHooks.verifyClientDataChallengeAndOrigin({
      body: { challengeToken: opt5178.res.body.challengeToken },
      response: { clientDataJSON: wrongPortClientData },
      expectedType: "webauthn.get",
      expectedMode: "login",
      expectedUserId: undefined,
      ctx: {
        app: envAuto.app,
        os: envAuto.os,
        security: envAuto.security,
        lib,
      },
    });
    assert.equal(crossPortBlocked.ok, false);
    assert.equal(crossPortBlocked.status, 403);
  } finally {
    envAuto.cleanup();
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
    "http://[::1]:8090/",
    "http://[fd0::1]/",
    "http://[fe8::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://100.88.1.2:8080/",
    "file:///etc/passwd",
  ];
  for (const url of blocked) {
    const check = lib.validateSafeUrl(url);
    assert.equal(check.ok, false, `Expected SSRF block for ${url}`);
  }
  const ok = lib.validateSafeUrl("https://github.com/pocketbase/pocketbase");
  assert.equal(ok.ok, true);
});

test("Security hardening: CBOR length DoS guard, SHA-256 vector, and TOTP unauthenticated/replay protection", () => {
  // 1. SHA-256("abc") matches NIST FIPS 180-4 vector
  const abcDigest = lib.sha256Bytes([0x61, 0x62, 0x63]);
  const hex = abcDigest.map((b) => b.toString(16).padStart(2, "0")).join("");
  assert.equal(hex, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

  // 2. Malicious CBOR array claiming 4,294,967,295 items with 0 payload bytes throws immediately instead of OOM looping
  assert.throws(() => {
    lib.decodeCborValue([0x9a, 0xff, 0xff, 0xff, 0xff], 0);
  }, /CBOR/);

  // 3. Unauthenticated TOTP verify without password is rejected (401), and 2fa code replay is blocked (400)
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
    const secret = tSetup.res.body.secret;
    const validCode = lib.generateTotpCode(secret, Date.now());

    // Enroll TOTP
    const enroll = env.makeEvent({ auth: userRec, body: { code: validCode, mode: "enroll" } });
    totpHooks.handleTotpVerify(enroll.e, { app: env.app, lib });
    assert.equal(enroll.res.status, 200);

    // Unauthenticated TOTP verify with email + validCode ONLY (no password) MUST be rejected with 401
    const noPass = env.makeEvent({
      body: { email: "admin@ktab.local", code: validCode },
    });
    totpHooks.handleTotpVerify(noPass.e, { app: env.app, lib });
    assert.equal(noPass.res.status, 401);

    // Authenticated 2fa succeeds once, then immediate replay of the same 6-digit code is rejected
    const first2fa = env.makeEvent({ auth: userRec, body: { code: validCode, mode: "2fa" } });
    totpHooks.handleTotpVerify(first2fa.e, { app: env.app, lib });
    assert.equal(first2fa.res.status, 200);

    const replay2fa = env.makeEvent({ auth: userRec, body: { code: validCode, mode: "2fa" } });
    totpHooks.handleTotpVerify(replay2fa.e, { app: env.app, lib });
    assert.equal(replay2fa.res.status, 400);
  } finally {
    env.cleanup();
  }
});
