// Minimal self-contained Chrome Manifest V3 type declarations so @ktab/extension
// compiles cleanly in offline environments without requiring @types/chrome.

declare namespace chrome {
  namespace runtime {
    interface MessageSender {
      id?: string;
      url?: string;
      origin?: string;
      tab?: tabs.Tab;
    }

    interface InstalledDetails {
      reason: string;
    }

    const id: string;
    const lastError: { message?: string } | undefined;

    function getURL(path: string): string;
    function sendMessage<TReq = unknown, TRes = unknown>(message: TReq): Promise<TRes>;
    const onInstalled: {
      addListener(callback: (details: InstalledDetails) => void): void;
    };
    const onMessage: {
      addListener(
        callback: (
          message: unknown,
          sender: MessageSender,
          sendResponse: (response?: unknown) => void,
        ) => boolean | void,
      ): void;
    };
  }

  namespace storage {
    interface StorageArea {
      get<T = Record<string, unknown>>(keys?: string | string[] | Record<string, unknown> | null): Promise<T>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(keys: string | string[]): Promise<void>;
    }

    const local: StorageArea;
  }

  namespace tabs {
    interface Tab {
      id?: number;
      title?: string;
      url?: string;
      favIconUrl?: string;
      active: boolean;
      pinned?: boolean;
      windowId: number;
    }

    function query(queryInfo: { active?: boolean; currentWindow?: boolean }): Promise<Tab[]>;
    function create(createProperties: { url?: string; active?: boolean }): Promise<Tab>;
  }

  namespace contextMenus {
    interface CreateProperties {
      id?: string;
      title?: string;
      contexts?: string[];
    }

    interface OnClickData {
      menuItemId: string | number;
      pageUrl?: string;
      linkUrl?: string;
      selectionText?: string;
    }

    function removeAll(): Promise<void>;
    function create(createProperties: CreateProperties, callback?: () => void): number | string;
    const onClicked: {
      addListener(callback: (info: OnClickData, tab?: tabs.Tab) => void): void;
    };
  }

  namespace permissions {
    interface Permissions {
      permissions?: string[];
      origins?: string[];
    }

    function contains(permissions: Permissions): Promise<boolean>;
    function request(permissions: Permissions): Promise<boolean>;
  }

  namespace action {
    function setBadgeText(details: { text?: string; tabId?: number }): Promise<void>;
    function setBadgeBackgroundColor(details: { color: string; tabId?: number }): Promise<void>;
  }
}
