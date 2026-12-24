/// <reference path="../pb_data/types.d.ts" />

/**
 * ktab 增量迁移：新增系统级在线热更新配置与状态表（system_update）
 * 所有规则设为 null，仅允许后端经过 role === "admin" 校验的自定义 Hook 访问。
 */
migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId("system_update");
      return;
    } catch (_) {
      // 不存在则创建
    }

    const collection = new Collection({
      name: "system_update",
      type: "base",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: "repo", type: "text", required: false, max: 256 },
        { name: "channel", type: "text", required: false, max: 32 },
        { name: "auto_check", type: "bool", required: false },
        { name: "github_proxy", type: "text", required: false, max: 1024 },
        { name: "github_token", type: "text", required: false, max: 512, hidden: true },
        { name: "latest_version", type: "text", required: false, max: 64 },
        { name: "latest_tag", type: "text", required: false, max: 64 },
        { name: "latest_published_at", type: "text", required: false, max: 64 },
        { name: "latest_notes", type: "text", required: false, max: 32768 },
        { name: "latest_html_url", type: "text", required: false, max: 2048 },
        { name: "latest_asset_url", type: "text", required: false, max: 2048 },
        { name: "latest_asset_size", type: "number", required: false },
        { name: "latest_sha256_url", type: "text", required: false, max: 2048 },
        { name: "latest_sha256", type: "text", required: false, max: 128 },
        { name: "last_checked_at", type: "text", required: false, max: 64 },
        { name: "last_checked_at_ms", type: "number", required: false },
        { name: "last_status", type: "text", required: false, max: 32 },
        { name: "last_message", type: "text", required: false, max: 1024 },
        { name: "history", type: "json", required: false, maxSize: 262144 },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
    });

    app.save(collection);
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId("system_update");
      app.delete(col);
    } catch (_) {
      // 忽略
    }
  }
);
