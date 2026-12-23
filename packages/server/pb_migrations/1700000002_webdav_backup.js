/// <reference path="../pb_data/types.d.ts" />

/**
 * ktab 增量迁移：新增系统级 SQLite WebDAV 备份配置表（system_webdav）
 * 所有规则设为 null，仅允许后端经过 role === "admin" 校验的自定义 Hook 访问。
 */
migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId("system_webdav");
      return;
    } catch (_) {
      // 不存在则创建
    }

    const collection = new Collection({
      name: "system_webdav",
      type: "base",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: "enabled", type: "bool", required: false },
        { name: "url", type: "text", required: false, max: 2048 },
        { name: "username", type: "text", required: false, max: 256 },
        { name: "password", type: "text", required: false, max: 512, hidden: true },
        { name: "remote_dir", type: "text", required: false, max: 512 },
        { name: "auto_interval_hours", type: "number", required: false },
        { name: "keep_local_count", type: "number", required: false },
        { name: "last_backup_at", type: "text", required: false, max: 64 },
        { name: "last_backup_at_ms", type: "number", required: false },
        { name: "last_backup_file", type: "text", required: false, max: 256 },
        { name: "last_backup_size", type: "number", required: false },
        { name: "last_status", type: "text", required: false, max: 32 },
        { name: "last_message", type: "text", required: false, max: 512 },
        { name: "history", type: "json", required: false, maxSize: 262144 },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
    });

    app.save(collection);
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId("system_webdav");
      app.delete(col);
    } catch (_) {
      // 忽略
    }
  }
);
