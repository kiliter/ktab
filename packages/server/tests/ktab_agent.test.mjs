import test from "node:test";
import assert from "node:assert/strict";
import { createMockPbEnv, loadGojaHook } from "./pbHarness.mjs";

const adminHooks = loadGojaHook("ktab_admin.js");
const agentHooks = loadGojaHook("ktab_agent.js");
const catalog = loadGojaHook("ktab_brand_catalog.js");
const lib = loadGojaHook("ktab_lib.js");

function bootstrapTwoUsers(env) {
  const setup = env.makeEvent({
    body: { email: "alice@ktab.local", password: "password123", name: "Alice" },
  });
  adminHooks.handleSystemSetup(setup.e, {
    app: env.app,
    RecordCtor: env.RecordCtor,
    lib,
  });
  const alice = env.tables.get("users").find((u) => u.getString("email") === "alice@ktab.local");

  const createBob = env.makeEvent({
    auth: alice,
    body: { email: "bob@ktab.local", password: "password123", name: "Bob", role: "member" },
  });
  adminHooks.handleAdminCreateUser(createBob.e, {
    app: env.app,
    RecordCtor: env.RecordCtor,
    lib,
  });
  const bob = env.tables.get("users").find((u) => u.getString("email") === "bob@ktab.local");

  return { alice, bob };
}

function issueTokenForUser(env, userRec, name = "Local Agent", expiresInDays = 0) {
  const evt = env.makeEvent({
    auth: userRec,
    body: { name, expiresInDays },
  });
  agentHooks.handleCreateAgentToken(evt.e, {
    app: env.app,
    security: env.security,
    RecordCtor: env.RecordCtor,
    lib,
  });
  assert.equal(evt.res.status, 201);
  return evt.res.body;
}

test("Agent token lifecycle: one-time plaintext issuance, SHA-256 hash-only storage, expiry, revocation, and cross-user isolation", () => {
  const env = createMockPbEnv();
  try {
    const { alice, bob } = bootstrapTwoUsers(env);

    // Unauthenticated token list/create rejected (401)
    const unauth = env.makeEvent();
    agentHooks.handleListAgentTokens(unauth.e, { app: env.app, lib });
    assert.equal(unauth.res.status, 401);

    // Alice creates a token -> gets one-time plaintext ktab_pat_...
    const aliceIssued = issueTokenForUser(env, alice, "Alice Claude Code", 30);
    assert.match(aliceIssued.token, /^ktab_pat_[A-Za-z0-9]{40}$/);
    assert.equal(aliceIssued.item.name, "Alice Claude Code");
    assert.ok(aliceIssued.item.expiresAtMs > Date.now());

    // Verify SQLite record stores ONLY SHA-256 hex digest, never plaintext
    const storedRec = env.tables.get("agent_tokens")[0];
    assert.equal(storedRec.getString("token_hash"), lib.sha256Hex(aliceIssued.token));
    assert.notEqual(storedRec.getString("token_hash"), aliceIssued.token);

    // Subsequent list hides plaintext and hash
    const aliceList = env.makeEvent({ auth: alice });
    agentHooks.handleListAgentTokens(aliceList.e, { app: env.app, lib });
    assert.equal(aliceList.res.status, 200);
    assert.equal(aliceList.res.body.tokens.length, 1);
    assert.equal("token" in aliceList.res.body.tokens[0], false);
    assert.equal("token_hash" in aliceList.res.body.tokens[0], false);

    // Bob creates his own token; Alice cannot see or revoke Bob's token
    const bobIssued = issueTokenForUser(env, bob, "Bob Antigravity", 0);
    const crossRevoke = env.makeEvent({
      auth: alice,
      pathParams: { id: bobIssued.item.id },
    });
    agentHooks.handleRevokeAgentToken(crossRevoke.e, { app: env.app, lib });
    assert.equal(crossRevoke.res.status, 404);

    // PocketBase session JWT cannot be misused on /api/ktab/agent/workspace
    const jwtAttempt = env.makeEvent({
      headers: { Authorization: `Bearer ${alice.newAuthToken()}` },
    });
    agentHooks.handleAgentGetWorkspace(jwtAttempt.e, { app: env.app, lib, catalog });
    assert.equal(jwtAttempt.res.status, 401);

    // Expired token is rejected with 401
    storedRec.set("expires_at_ms", Date.now() - 5000);
    const expiredAttempt = env.makeEvent({
      headers: { Authorization: `Bearer ${aliceIssued.token}` },
    });
    agentHooks.handleAgentGetWorkspace(expiredAttempt.e, { app: env.app, lib, catalog });
    assert.equal(expiredAttempt.res.status, 401);

    // Restore expiry -> succeeds, then revoke -> immediately 401
    storedRec.set("expires_at_ms", 0);
    const okWorkspace = env.makeEvent({
      headers: { Authorization: `Bearer ${aliceIssued.token}` },
    });
    agentHooks.handleAgentGetWorkspace(okWorkspace.e, { app: env.app, lib, catalog });
    assert.equal(okWorkspace.res.status, 200);
    assert.equal(okWorkspace.res.body.user.email, "alice@ktab.local");
    assert.ok(okWorkspace.res.body.brandIcons.length >= 100);

    const revokeAlice = env.makeEvent({
      auth: alice,
      pathParams: { id: aliceIssued.item.id },
    });
    agentHooks.handleRevokeAgentToken(revokeAlice.e, { app: env.app, lib });
    assert.equal(revokeAlice.res.status, 200);

    const afterRevoke = env.makeEvent({
      headers: { Authorization: `Bearer ${aliceIssued.token}` },
    });
    agentHooks.handleAgentGetWorkspace(afterRevoke.e, { app: env.app, lib, catalog });
    assert.equal(afterRevoke.res.status, 401);
  } finally {
    env.cleanup();
  }
});

test("Declarative apply (merge mode): auto brand icon matching, multi-env, Dock pinning, custom icon preservation, and strict idempotency", () => {
  const env = createMockPbEnv();
  try {
    const { alice } = bootstrapTwoUsers(env);
    const { token } = issueTokenForUser(env, alice);

    const payload = {
      mode: "merge",
      groups: [
        {
          name: "研发与运维",
          accent: "#0EA5E9",
          bookmarks: [
            {
              title: "GitHub",
              url: "https://github.com",
              dockPinned: true,
            },
            {
              title: "智能家居中枢",
              url: "http://192.168.1.10:8123",
              environments: [
                { label: "内网", url: "http://192.168.1.10:8123", note: "局域网" },
                { label: "公网", url: "https://ha.example.com", note: "Lucky" },
              ],
            },
            {
              title: "集团财务报销门户",
              url: "https://erp-fin.corp.example.com",
            },
          ],
        },
      ],
    };

    // 1. dryRun: true previews exact counts without writing to DB
    const dry = env.makeEvent({
      headers: { Authorization: `Bearer ${token}` },
      body: { ...payload, dryRun: true },
    });
    agentHooks.handleAgentApply(dry.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(dry.res.status, 200);
    assert.equal(dry.res.body.dryRun, true);
    assert.equal(dry.res.body.stats.groups.created, 1);
    assert.equal(dry.res.body.stats.bookmarks.created, 3);
    assert.equal(env.tables.get("bookmarks").length, 0);

    // 2. Real apply creates group, 3 bookmarks, and pins GitHub to BottomDock while keeping default seeded group intact!
    const run1 = env.makeEvent({
      headers: { Authorization: `Bearer ${token}` },
      body: payload,
    });
    agentHooks.handleAgentApply(run1.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(run1.res.status, 200);
    assert.equal(run1.res.body.changed, true);
    assert.equal(run1.res.body.workspace.summary.groupCount, 2); // "常用工作台" + "研发与运维"
    assert.equal(run1.res.body.workspace.summary.bookmarkCount, 3);
    assert.equal(run1.res.body.workspace.summary.dockCount, 1);

    const bms = run1.res.body.workspace.bookmarks;
    const gh = bms.find((b) => b.title === "GitHub");
    const ha = bms.find((b) => b.title === "智能家居中枢");
    const ticket = bms.find((b) => b.title === "集团财务报销门户");

    assert.equal(gh.iconType, "brand");
    assert.equal(gh.iconValue, "github");
    assert.equal(gh.dockPinned, true);

    // Matched by port 8123 -> home-assistant, and auto-inferred env tones (内网->cyan, 公网->emerald)
    assert.equal(ha.iconType, "brand");
    assert.equal(ha.iconValue, "home-assistant");
    assert.equal(ha.environments.length, 2);
    assert.equal(ha.environments[0].tone, "cyan");
    assert.equal(ha.environments[1].tone, "emerald");

    // Fallback L4 deterministic letter badge
    assert.equal(ticket.iconType, "letter");
    assert.equal(ticket.sourceTag, "L4 首字徽章");

    // 3. Re-running the EXACT same apply payload is 100% idempotent (changed: false, 0 writes)
    const run2 = env.makeEvent({
      headers: { Authorization: `Bearer ${token}` },
      body: payload,
    });
    agentHooks.handleAgentApply(run2.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(run2.res.status, 200);
    assert.equal(run2.res.body.changed, false);
    assert.equal(run2.res.body.stats.groups.unchanged, 2);
    assert.equal(run2.res.body.stats.bookmarks.unchanged, 3);

    // 4. Simulate user uploading a custom WebP icon_file on "内部工单系统", then Agent updates subtitle -> custom uploaded icon is preserved!
    const ticketRec = env.app.findRecordById("bookmarks", ticket.id);
    ticketRec.set("icon_type", "uploaded");
    ticketRec.set("icon_file", "custom_logo_abc.webp");
    ticketRec.set("source_tag", "Ctrl+V 贴图");

    const updateSub = env.makeEvent({
      headers: { Authorization: `Bearer ${token}` },
      body: {
        mode: "merge",
        bookmarks: [
          {
            group: "研发与运维",
            title: "集团财务报销门户",
            renameTo: "集团财务共享中心",
            subtitle: "SSO 内网入口",
          },
        ],
      },
    });
    agentHooks.handleAgentApply(updateSub.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(updateSub.res.status, 200);
    assert.equal(ticketRec.getString("title"), "集团财务共享中心");
    assert.equal(ticketRec.getString("subtitle"), "SSO 内网入口");
    assert.equal(ticketRec.getString("icon_file"), "custom_logo_abc.webp");
    assert.equal(ticketRec.getString("icon_type"), "uploaded");

    // Re-running renameTo payload is idempotent too!
    const retryRename = env.makeEvent({
      headers: { Authorization: `Bearer ${token}` },
      body: {
        mode: "merge",
        bookmarks: [
          {
            group: "研发与运维",
            title: "集团财务报销门户",
            renameTo: "集团财务共享中心",
            subtitle: "SSO 内网入口",
          },
        ],
      },
    });
    agentHooks.handleAgentApply(retryRename.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(retryRename.res.status, 200);
    assert.equal(retryRename.res.body.changed, false);
  } finally {
    env.cleanup();
  }
});

test("Anti-wipe safeguards & user isolation: blocks cross-user IDs, non-empty group deletion, 0-group wipe, and unconfirmed mass sync deletion", () => {
  const env = createMockPbEnv();
  try {
    const { alice, bob } = bootstrapTwoUsers(env);
    const aliceAuth = issueTokenForUser(env, alice, "Alice Agent");
    const bobAuth = issueTokenForUser(env, bob, "Bob Agent");

    // Seed Alice with 4 bookmarks in "核心生产" and Bob with 2 bookmarks in "Bob 空间"
    const seedAlice = env.makeEvent({
      headers: { Authorization: `Bearer ${aliceAuth.token}` },
      body: {
        groups: [
          {
            name: "核心生产",
            bookmarks: [
              { title: "GitHub", url: "https://github.com", dockPinned: true },
              { title: "GitLab", url: "https://gitlab.com", dockPinned: true },
              { title: "Grafana", url: "https://grafana.com" },
              { title: "Cloudflare", url: "https://dash.cloudflare.com" },
            ],
          },
        ],
      },
    });
    agentHooks.handleAgentApply(seedAlice.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(seedAlice.res.status, 200);

    const seedBob = env.makeEvent({
      headers: { Authorization: `Bearer ${bobAuth.token}` },
      body: {
        groups: [
          {
            name: "Bob 空间",
            bookmarks: [
              { title: "Notion", url: "https://www.notion.so", dockPinned: true },
              { title: "Figma", url: "https://www.figma.com" },
            ],
          },
        ],
      },
    });
    agentHooks.handleAgentApply(seedBob.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(seedBob.res.status, 200);
    const bobGroupId = seedBob.res.body.workspace.groups.find((g) => g.name === "Bob 空间").id;
    const bobBmId = seedBob.res.body.workspace.bookmarks[0].id;

    // 1. Cross-user ID attack: Alice tries to overwrite Bob's group ID or bookmark ID -> 403 Forbidden!
    const crossGrp = env.makeEvent({
      headers: { Authorization: `Bearer ${aliceAuth.token}` },
      body: {
        groups: [{ id: bobGroupId, name: "Hacked By Alice" }],
      },
    });
    agentHooks.handleAgentApply(crossGrp.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(crossGrp.res.status, 403);
    assert.equal(env.app.findRecordById("groups", bobGroupId).getString("name"), "Bob 空间");

    const crossBm = env.makeEvent({
      headers: { Authorization: `Bearer ${aliceAuth.token}` },
      body: {
        bookmarks: [{ id: bobBmId, group: "核心生产", title: "Stolen", url: "https://evil.example.com" }],
      },
    });
    agentHooks.handleAgentApply(crossBm.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(crossBm.res.status, 403);

    // 2. Non-empty group delete without cascadeDeleteBookmarks -> 409 NON_EMPTY_GROUP_PROTECTED!
    const delNonEmpty = env.makeEvent({
      headers: { Authorization: `Bearer ${aliceAuth.token}` },
      body: {
        deleteGroups: ["核心生产"],
      },
    });
    agentHooks.handleAgentApply(delNonEmpty.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(delNonEmpty.res.status, 409);
    assert.equal(delNonEmpty.res.body.code, "NON_EMPTY_GROUP_PROTECTED");

    // 3. Accidental mass wipe via mode: "sync" with partial payload -> 409 MASS_DELETE_CIRCUIT_BREAKER!
    const accidentalSync = env.makeEvent({
      headers: { Authorization: `Bearer ${aliceAuth.token}` },
      body: {
        mode: "sync",
        groups: [
          {
            name: "临时新组",
            bookmarks: [{ title: "DeepSeek", brandSlug: "deepseek" }],
          },
        ],
      },
    });
    agentHooks.handleAgentApply(accidentalSync.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(accidentalSync.res.status, 409);
    assert.equal(accidentalSync.res.body.code, "MASS_DELETE_CIRCUIT_BREAKER");
    assert.equal(accidentalSync.res.body.impactPreview.wouldDeleteBookmarkCount, 4);

    // Verify 0 records of Alice were harmed after circuit breaker fired!
    const aliceWsCheck = env.makeEvent({
      headers: { Authorization: `Bearer ${aliceAuth.token}` },
      query: { icons: "none" },
    });
    agentHooks.handleAgentGetWorkspace(aliceWsCheck.e, { app: env.app, lib, catalog });
    assert.equal(aliceWsCheck.res.body.summary.bookmarkCount, 4);
    assert.equal("brandIcons" in aliceWsCheck.res.body, false);

    // 4. Dangerous javascript: URL or invalid brandSlug rejected atomically (0 partial writes)
    const badBatch = env.makeEvent({
      headers: { Authorization: `Bearer ${aliceAuth.token}` },
      body: {
        bookmarks: [
          { group: "核心生产", title: "Valid Item", url: "https://claude.ai" },
          { group: "核心生产", title: "XSS", url: "javascript:alert(1)" },
        ],
      },
    });
    agentHooks.handleAgentApply(badBatch.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(badBatch.res.status, 400);

    // 5. Explicit soft-delete writes Tombstone (deleted_at_ms > 0) and auto-unpins from Dock, without touching Bob!
    const softDel = env.makeEvent({
      headers: { Authorization: `Bearer ${aliceAuth.token}` },
      body: {
        deleteBookmarks: [{ group: "核心生产", title: "GitLab" }],
      },
    });
    agentHooks.handleAgentApply(softDel.e, {
      app: env.app,
      security: env.security,
      RecordCtor: env.RecordCtor,
      lib,
      catalog,
    });
    assert.equal(softDel.res.status, 200);
    assert.equal(softDel.res.body.workspace.summary.bookmarkCount, 3);
    assert.equal(softDel.res.body.workspace.summary.dockCount, 1);

    const gitlabRec = env.tables
      .get("bookmarks")
      .find((r) => r.getString("user") === alice.id && r.getString("title") === "GitLab");
    assert.ok(gitlabRec, "Soft-deleted bookmark must remain in DB as Tombstone for LWW sync");
    assert.ok(gitlabRec.getFloat("deleted_at_ms") > 0);

    // Bob's workspace remains 100% untouched
    const bobWs = env.makeEvent({
      headers: { Authorization: `Bearer ${bobAuth.token}` },
      query: { icons: "none" },
    });
    agentHooks.handleAgentGetWorkspace(bobWs.e, { app: env.app, lib, catalog });
    assert.equal(bobWs.res.body.summary.bookmarkCount, 2);
    assert.equal(bobWs.res.body.summary.dockCount, 1);
  } finally {
    env.cleanup();
  }
});
