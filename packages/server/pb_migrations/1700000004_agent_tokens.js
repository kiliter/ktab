/// <reference path="../pb_data/types.d.ts" />

/**
 * ktab 增量迁移：新增本地 AI Agent 访问令牌表（agent_tokens）
 *
 * 安全基线：
 *  1. 全部 Collection API 规则设为 null，严禁通过通用 /api/collections/agent_tokens/* 直接读写；
 *  2. 数据库仅存储 SHA-256 哈希（token_hash，且标记 hidden: true），永不落盘明文 Token；
 *  3. 严格绑定 user 外键并开启 cascadeDelete，配合 autodate 系统字段满足 PB v0.23+ 排序要求。
 */
migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId("agent_tokens");
      return;
    } catch (_) {
      // 不存在则创建
    }

    const usersCollection = app.findCollectionByNameOrId("users");

    const collection = new Collection({
      name: "agent_tokens",
      type: "base",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: "user",
          type: "relation",
          required: true,
          collectionId: usersCollection.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: "name", type: "text", required: true, max: 120 },
        { name: "token_prefix", type: "text", required: true, max: 40 },
        {
          name: "token_hash",
          type: "text",
          required: true,
          max: 128,
          hidden: true,
        },
        { name: "last_used_at", type: "text", required: false, max: 64 },
        { name: "last_used_ip", type: "text", required: false, max: 128 },
        { name: "expires_at_ms", type: "number", required: false },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_agent_tokens_hash ON agent_tokens (token_hash)",
        "CREATE INDEX idx_agent_tokens_user ON agent_tokens (user)",
      ],
    });

    app.save(collection);
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId("agent_tokens");
      app.delete(col);
    } catch (_) {
      // 忽略已删除集合
    }
  }
);
