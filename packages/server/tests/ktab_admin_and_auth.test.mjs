import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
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
    assert.equal(s1.res.body.initialized, false);
    assert.equal(s1.res.body.allowSelfRegister, false);
    assert.match(s1.res.body.instanceId, /^inst-\d+-\d+$/);

    // First-boot setup creates admin + default group
    const setup1 = env.makeEvent({
      body: { email: "boss@ktab.local", password: "strongpassword", name: "Boss" },
    });
    adminHooks.handleSystemSetup(setup1.e, { app: env.app, RecordCtor: env.RecordCtor });
    assert.equal(setup1.res.status, 200);
    assert.equal(setup1.res.body.initialized, true);
    assert.equal(setup1.res.body.record.role, "admin");
    assert.equal(env.tables.get("groups").length, 1);

    // Status now initialized (and keeps stable in-memory instanceId within same process)
    const s2 = env.makeEvent();
    adminHooks.handleSystemStatus(s2.e, { app: env.app });
    assert.deepEqual(s2.res.body, {
      initialized: true,
      allowSelfRegister: false,
      instanceId: s1.res.body.instanceId,
    });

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

// ============================================================================
// WebAuthn CBOR / COSE 真实密钥编码辅助器（用于构造真实 P-256 / RS256 注册与断言载荷）
// ============================================================================

function cborHead(major, len) {
  if (len < 24) return Buffer.from([(major << 5) | len]);
  if (len < 256) return Buffer.from([(major << 5) | 24, len]);
  return Buffer.from([(major << 5) | 25, (len >> 8) & 0xff, len & 0xff]);
}

function cborInt(n) {
  if (n >= 0) return cborHead(0, n);
  return cborHead(1, -1 - n);
}

function cborBytes(buf) {
  const b = Buffer.from(buf);
  return Buffer.concat([cborHead(2, b.length), b]);
}

function cborText(str) {
  const b = Buffer.from(str, "utf8");
  return Buffer.concat([cborHead(3, b.length), b]);
}

function cborBool(val) {
  return Buffer.from([val ? 0xf5 : 0xf4]);
}

function cborMap(pairs) {
  const chunks = [cborHead(5, pairs.length)];
  for (const [k, v] of pairs) {
    chunks.push(k, v);
  }
  return Buffer.concat(chunks);
}

function encodeP256CoseKey(pubKeyObj) {
  const jwk = pubKeyObj.export({ format: "jwk" });
  const xBuf = Buffer.from(jwk.x, "base64url");
  const yBuf = Buffer.from(jwk.y, "base64url");
  assert.equal(xBuf.length, 32);
  assert.equal(yBuf.length, 32);
  return cborMap([
    [cborInt(1), cborInt(2)], // kty: EC2
    [cborInt(3), cborInt(-7)], // alg: ES256
    [cborInt(-1), cborInt(1)], // crv: P-256
    [cborInt(-2), cborBytes(xBuf)], // x
    [cborInt(-3), cborBytes(yBuf)], // y
  ]);
}

function encodeRsaCoseKey(pubKeyObj) {
  const jwk = pubKeyObj.export({ format: "jwk" });
  const nBuf = Buffer.from(jwk.n, "base64url");
  const eBuf = Buffer.from(jwk.e, "base64url");
  return cborMap([
    [cborInt(1), cborInt(3)], // kty: RSA
    [cborInt(3), cborInt(-257)], // alg: RS256
    [cborInt(-1), cborBytes(nBuf)], // n
    [cborInt(-2), cborBytes(eBuf)], // e
  ]);
}

function buildAuthenticatorData({
  rpId,
  flags,
  counter,
  aaguidHex = "",
  credentialIdBuf = null,
  coseKeyBuf = null,
  extensionsBuf = null,
}) {
  const rpIdHash = crypto.createHash("sha256").update(rpId).digest();
  const cnt = Buffer.alloc(4);
  cnt.writeUInt32BE(counter >>> 0, 0);
  const parts = [rpIdHash, Buffer.from([flags]), cnt];
  if (flags & 0x40) {
    const aaguid = Buffer.from(aaguidHex.replace(/-/g, ""), "hex");
    const lenBuf = Buffer.alloc(2);
    lenBuf.writeUInt16BE(credentialIdBuf.length, 0);
    parts.push(aaguid, lenBuf, credentialIdBuf, coseKeyBuf);
  }
  if ((flags & 0x80) && extensionsBuf) {
    parts.push(extensionsBuf);
  }
  return Buffer.concat(parts);
}

test("WebAuthn Passkey real ECDSA P-256 & RS256 cryptographic verification: accepts genuine signatures, blocks 1-byte tampered/forged signatures & tampered challenges with 401, and avoids userId leak in public options", () => {
  const env = createMockPbEnv();
  try {
    const setup = env.makeEvent({
      body: { email: "admin@ktab.local", password: "password123", name: "Admin" },
    });
    adminHooks.handleSystemSetup(setup.e, { app: env.app, RecordCtor: env.RecordCtor, lib });
    const userRec = env.tables.get("users")[0];

    const origin = "http://localhost:5178";
    const rpId = "localhost";

    // 1. Generate real NIST P-256 keypair + attacker P-256 keypair
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", {
      namedCurve: "P-256",
    });
    const attackerKeys = crypto.generateKeyPairSync("ec", {
      namedCurve: "P-256",
    });

    const coseKeyBuf = encodeP256CoseKey(publicKey);
    const spkiDerBuf = publicKey.export({ type: "spki", format: "der" });
    const credIdBuf = crypto.randomBytes(32);
    const credIdB64 = credIdBuf.toString("base64url");
    // Bitwarden AAGUID + trailing ED (0x80) credProps extension to verify exact COSE slice boundary!
    const bitwardenAaguid = "d548826e-79b4-db40-a3d8-11116f7e8349";
    const credPropsExt = cborMap([
      [cborText("credProps"), cborMap([[cborText("rk"), cborBool(true)]])],
    ]);

    // 2. Request registration options & register real Passkey
    const regOpt = env.makeEvent({
      auth: userRec,
      body: { mode: "register" },
      headers: { Origin: origin, Host: "localhost:5178" },
    });
    passkeyHooks.handlePasskeyOptions(regOpt.e, {
      app: env.app,
      os: env.os,
      security: env.security,
      lib,
    });
    assert.equal(regOpt.res.status, 200);

    const regAuthData = buildAuthenticatorData({
      rpId,
      flags: 0x01 | 0x04 | 0x40 | 0x80, // UP | UV | AT | ED
      counter: 1,
      aaguidHex: bitwardenAaguid,
      credentialIdBuf: credIdBuf,
      coseKeyBuf,
      extensionsBuf: credPropsExt,
    });
    const attestationObjBuf = cborMap([
      [cborText("fmt"), cborText("none")],
      [cborText("attStmt"), cborMap([])],
      [cborText("authData"), cborBytes(regAuthData)],
    ]);
    const regClientDataB64 = Buffer.from(
      JSON.stringify({
        type: "webauthn.create",
        challenge: regOpt.res.body.challenge,
        origin,
      }),
      "utf8"
    ).toString("base64url");

    const regCall = env.makeEvent({
      auth: userRec,
      headers: { Origin: origin, "User-Agent": "Mozilla/5.0 Macintosh" },
      body: {
        challengeToken: regOpt.res.body.challengeToken,
        id: credIdB64,
        rawId: credIdB64,
        type: "public-key",
        name: "MacBook Bitwarden",
        response: {
          clientDataJSON: regClientDataB64,
          attestationObject: attestationObjBuf.toString("base64url"),
          publicKey: spkiDerBuf.toString("base64url"),
        },
      },
    });
    passkeyHooks.handlePasskeyRegister(regCall.e, {
      app: env.app,
      os: env.os,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
    });
    assert.equal(regCall.res.status, 200);
    assert.equal(regCall.res.body.platform, "Bitwarden");

    // Verify stored public_key is exact pure COSE_Key Base64URL (extensions stripped!)
    const storedPkRec = env.tables.get("passkeys")[0];
    assert.equal(storedPkRec.getString("public_key"), coseKeyBuf.toString("base64url"));

    // 3. Public login options: returns allowCredentials for existing user without leaking internal user.id in challengeToken
    const optExisting = env.makeEvent({
      body: { mode: "login", email: "admin@ktab.local" },
      headers: { Origin: origin },
    });
    passkeyHooks.handlePasskeyOptions(optExisting.e, {
      app: env.app,
      os: env.os,
      security: env.security,
      lib,
    });
    assert.equal(optExisting.res.status, 200);
    assert.equal(optExisting.res.body.allowCredentials.length, 1);
    assert.deepEqual(Object.keys(optExisting.res.body.allowCredentials[0]).sort(), ["id", "type"]);

    const decodedExistingToken = JSON.parse(
      Buffer.from(optExisting.res.body.challengeToken.split(".")[0], "base64url").toString("utf8")
    );
    assert.equal(decodedExistingToken.u, "", "Public login challengeToken must NOT leak internal user.id");
    assert.equal(decodedExistingToken.eh.length, 24);

    const optUnknown = env.makeEvent({
      body: { mode: "login", email: "nobody@ktab.local" },
      headers: { Origin: origin },
    });
    passkeyHooks.handlePasskeyOptions(optUnknown.e, {
      app: env.app,
      os: env.os,
      security: env.security,
      lib,
    });
    const decodedUnknownToken = JSON.parse(
      Buffer.from(optUnknown.res.body.challengeToken.split(".")[0], "base64url").toString("utf8")
    );
    assert.equal(decodedUnknownToken.u, "");
    assert.equal(decodedUnknownToken.eh.length, 24);

    // Helper to issue a fresh login challenge and build a signed assertion
    function makeSignedAssertion({ signKey = privateKey, counter = 2, challengeOverride = null }) {
      const lOpt = env.makeEvent({
        body: { mode: "login", email: "admin@ktab.local" },
        headers: { Origin: origin },
      });
      passkeyHooks.handlePasskeyOptions(lOpt.e, {
        app: env.app,
        os: env.os,
        security: env.security,
        lib,
      });
      const authData = buildAuthenticatorData({
        rpId,
        flags: 0x01 | 0x04,
        counter,
      });
      const clientDataBuf = Buffer.from(
        JSON.stringify({
          type: "webauthn.get",
          challenge: challengeOverride || lOpt.res.body.challenge,
          origin,
        }),
        "utf8"
      );
      const clientDataHash = crypto.createHash("sha256").update(clientDataBuf).digest();
      const derSig = crypto.sign("sha256", Buffer.concat([authData, clientDataHash]), signKey);
      return {
        challengeToken: lOpt.res.body.challengeToken,
        authData,
        clientDataBuf,
        derSig,
      };
    }

    // 4. Case A: Tamper 1 byte of genuine DER ECDSA signature (keeps valid DER structure!) -> MUST be rejected with 401 and NOT advance counter!
    const tampered = makeSignedAssertion({ counter: 2 });
    const mutatedSig = Buffer.from(tampered.derSig);
    mutatedSig[mutatedSig.length - 1] ^= 0x01; // flip 1 bit in integer s
    const badSigCall = env.makeEvent({
      headers: { Origin: origin },
      body: {
        challengeToken: tampered.challengeToken,
        id: credIdB64,
        rawId: credIdB64,
        type: "public-key",
        response: {
          clientDataJSON: tampered.clientDataBuf.toString("base64url"),
          authenticatorData: tampered.authData.toString("base64url"),
          signature: mutatedSig.toString("base64url"),
        },
      },
    });
    passkeyHooks.handlePasskeyLogin(badSigCall.e, {
      app: env.app,
      os: env.os,
      security: env.security,
      lib,
    });
    assert.equal(badSigCall.res.status, 401);
    assert.equal(storedPkRec.getInt("counter"), 1, "Failed signature must not advance counter");

    // 5. Case B: Valid DER signature forged with a different P-256 private key -> MUST be rejected with 401!
    const wrongKeyAttempt = makeSignedAssertion({ signKey: attackerKeys.privateKey, counter: 2 });
    const wrongKeyCall = env.makeEvent({
      headers: { Origin: origin },
      body: {
        challengeToken: wrongKeyAttempt.challengeToken,
        id: credIdB64,
        rawId: credIdB64,
        type: "public-key",
        response: {
          clientDataJSON: wrongKeyAttempt.clientDataBuf.toString("base64url"),
          authenticatorData: wrongKeyAttempt.authData.toString("base64url"),
          signature: wrongKeyAttempt.derSig.toString("base64url"),
        },
      },
    });
    passkeyHooks.handlePasskeyLogin(wrongKeyCall.e, {
      app: env.app,
      os: env.os,
      security: env.security,
      lib,
    });
    assert.equal(wrongKeyCall.res.status, 401);

    // 6. Case C: Tampered challenge in clientDataJSON -> MUST be rejected with 401!
    const badChallengeAttempt = makeSignedAssertion({
      counter: 2,
      challengeOverride: "tampered_challenge_value_12345",
    });
    const badChallengeCall = env.makeEvent({
      headers: { Origin: origin },
      body: {
        challengeToken: badChallengeAttempt.challengeToken,
        id: credIdB64,
        rawId: credIdB64,
        type: "public-key",
        response: {
          clientDataJSON: badChallengeAttempt.clientDataBuf.toString("base64url"),
          authenticatorData: badChallengeAttempt.authData.toString("base64url"),
          signature: badChallengeAttempt.derSig.toString("base64url"),
        },
      },
    });
    passkeyHooks.handlePasskeyLogin(badChallengeCall.e, {
      app: env.app,
      os: env.os,
      security: env.security,
      lib,
    });
    assert.equal(badChallengeCall.res.status, 401);

    // 7. Case D: Genuine ECDSA P-256 signature succeeds -> 200 OK, issues JWT and advances counter to 2!
    const genuine = makeSignedAssertion({ counter: 2 });
    const okLogin = env.makeEvent({
      headers: { Origin: origin },
      body: {
        challengeToken: genuine.challengeToken,
        id: credIdB64,
        rawId: credIdB64,
        type: "public-key",
        response: {
          clientDataJSON: genuine.clientDataBuf.toString("base64url"),
          authenticatorData: genuine.authData.toString("base64url"),
          signature: genuine.derSig.toString("base64url"),
          userHandle: Buffer.from(userRec.id, "utf8").toString("base64url"),
        },
      },
    });
    passkeyHooks.handlePasskeyLogin(okLogin.e, {
      app: env.app,
      os: env.os,
      security: env.security,
      lib,
    });
    assert.equal(okLogin.res.status, 200);
    assert.equal(okLogin.res.body.authMethod, "passkey");
    assert.ok(okLogin.res.body.token.startsWith("pb_jwt_"));
    assert.equal(storedPkRec.getInt("counter"), 2);

    // 8. Case E: RS256 (alg: -257, 2048-bit RSA) COSE key signature verification + 1-byte tamper rejection
    const rsaKeys = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const rsaCoseB64 = encodeRsaCoseKey(rsaKeys.publicKey).toString("base64url");
    const rsaAuthData = buildAuthenticatorData({ rpId, flags: 0x05, counter: 1 });
    const rsaClientData = Buffer.from(
      JSON.stringify({ type: "webauthn.get", challenge: "rsa_ch_1", origin }),
      "utf8"
    );
    const rsaSignedPayload = Buffer.concat([
      rsaAuthData,
      crypto.createHash("sha256").update(rsaClientData).digest(),
    ]);
    const rsaSig = crypto.sign("sha256", rsaSignedPayload, rsaKeys.privateKey);

    assert.equal(
      lib.verifyWebAuthnSignature({
        publicKeyB64Url: rsaCoseB64,
        authenticatorDataBytes: Array.from(rsaAuthData),
        clientDataBytes: Array.from(rsaClientData),
        signatureBytes: Array.from(rsaSig),
      }),
      true
    );
    const tamperedRsaSig = Buffer.from(rsaSig);
    tamperedRsaSig[128] ^= 0x01;
    assert.equal(
      lib.verifyWebAuthnSignature({
        publicKeyB64Url: rsaCoseB64,
        authenticatorDataBytes: Array.from(rsaAuthData),
        clientDataBytes: Array.from(rsaClientData),
        signatureBytes: Array.from(tamperedRsaSig),
      }),
      false
    );
  } finally {
    env.cleanup();
  }
});

test("main.pb.js configures $apis.bodyLimit (64KB on auth/meta, 2MB on agent/apply) and degrades gracefully if bodyLimit is absent", () => {
  const registeredWithLimit = [];
  loadGojaHook("main.pb.js", {
    routerUse() {},
    cronAdd() {},
    routerAdd(method, path, handler, ...middlewares) {
      registeredWithLimit.push({ method, path, middlewares });
    },
    $apis: {
      requireAuth: () => ({ kind: "requireAuth" }),
      bodyLimit: (bytes) => ({ kind: "bodyLimit", bytes }),
    },
  });

  const findRoute = (method, path) =>
    registeredWithLimit.find((r) => r.method === method && r.path === path);

  for (const path of [
    "/api/ktab/fetch-meta",
    "/api/ktab/auth/passkey/options",
    "/api/ktab/auth/passkey/register",
    "/api/ktab/auth/passkey/login",
    "/api/ktab/auth/totp/setup",
    "/api/ktab/auth/totp/verify",
    "/api/ktab/auth/totp/disable",
    "/api/ktab/system/setup",
    "/api/ktab/auth/agent-tokens",
  ]) {
    const route = findRoute("POST", path);
    assert.ok(route, `Expected POST ${path} to be registered`);
    assert.ok(
      route.middlewares.some((m) => m && m.kind === "bodyLimit" && m.bytes === 65536),
      `Expected 64KB bodyLimit on POST ${path}`
    );
  }

  const applyRoute = findRoute("POST", "/api/ktab/agent/apply");
  assert.ok(applyRoute);
  assert.ok(
    applyRoute.middlewares.some((m) => m && m.kind === "bodyLimit" && m.bytes === 2097152),
    "Expected 2MB bodyLimit on POST /api/ktab/agent/apply"
  );

  // Also ensure compatibility when $apis.bodyLimit is not defined
  const registeredWithoutLimit = [];
  loadGojaHook("main.pb.js", {
    routerUse() {},
    cronAdd() {},
    routerAdd(method, path, handler, ...middlewares) {
      registeredWithoutLimit.push({ method, path, middlewares });
    },
    $apis: {
      requireAuth: () => ({ kind: "requireAuth" }),
    },
  });
  assert.equal(registeredWithoutLimit.length, registeredWithLimit.length);
});
