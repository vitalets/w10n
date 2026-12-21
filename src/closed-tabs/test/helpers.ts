/**
 * Provides browser tabs and session storage that persist independently of the worker.
 */

import { vi } from 'vitest';

/**
 * Creates a tab with the native fields used during ordinary browsing.
 */
export function createTab(id: number, properties: Partial<chrome.tabs.Tab> = {}) {
  return {
    id,
    windowId: 1,
    index: 0,
    pinned: false,
    incognito: false,
    active: false,
    highlighted: false,
    selected: false,
    discarded: false,
    autoDiscardable: true,
    groupId: -1,
    frozen: false,
    lastAccessed: 1000,
    ...properties,
  };
}

/**
 * Provides a session storage area shared by successive workers.
 */
export function createSessionStorage() {
  const values: Record<string, unknown> = {};
  return {
    get: vi.fn(async (key: string) => structuredClone({ [key]: values[key] })),
    set: vi.fn(async (items: Record<string, unknown>) => {
      Object.assign(values, structuredClone(items));
    }),
  };
}

/**
 * Installs native tab events and a query result for a worker.
 */
export function installChrome(openTabs: chrome.tabs.Tab[] = [], session = createSessionStorage()) {
  const tabs = {
    query: vi.fn(async () => openTabs),
    get: vi.fn<(tabId: number) => Promise<chrome.tabs.Tab>>(),
    onCreated: createEvent<[chrome.tabs.Tab]>(),
    onUpdated: createEvent<[number, chrome.tabs.OnUpdatedInfo, chrome.tabs.Tab]>(),
    onAttached: createEvent<[number, chrome.tabs.OnAttachedInfo]>(),
    onReplaced: createEvent<[number, number]>(),
    onRemoved: createEvent<[number, chrome.tabs.OnRemovedInfo]>(),
  };
  vi.stubGlobal('chrome', { tabs, storage: { session } });
  return tabs;
}

/**
 * Delivers mock Chrome events to the registered listeners.
 */
function createEvent<Args extends unknown[]>() {
  const listeners: ((...args: Args) => void)[] = [];
  return {
    addListener(listener: (...args: Args) => void) {
      listeners.push(listener);
    },
    emit(...args: Args) {
      for (const listener of listeners) listener(...args);
    },
  };
}
