/**
 * Reports the last known details of a tab when it closes.
 */

type TabSnapshot = {
  id: number;
  windowId: number;
  url?: string;
  title?: string;
  favIconUrl?: string;
  pinned: boolean;
  incognito: boolean;
  openerTabId?: number;
};

type TabSnapshots = Record<number, TabSnapshot>;
type TabClosedInfo = { isWindowClosing: boolean };
type TabClosedListener = (tab: TabSnapshot, info: TabClosedInfo) => void;

/**
 * Session storage key for snapshots of open tabs.
 */
const STORAGE_KEY = 'closedTabsSnapshots';

/**
 * Callbacks registered for closed tab events.
 */
const listeners = new Set<TabClosedListener>();

let started = false;
let tabEventQueue = Promise.resolve();
let tabSnapshots: TabSnapshots | undefined;

/**
 * Subscribes to closed tab events.
 */
export const onTabClosed = {
  /**
   * Registers a callback for closed tabs with known snapshots.
   */
  addListener(listener: TabClosedListener) {
    listeners.add(listener);
  },

  /**
   * Removes a previously registered callback.
   */
  removeListener(listener: TabClosedListener) {
    listeners.delete(listener);
  },
};

/**
 * Registers Chrome listeners synchronously and starts loading snapshots in the background.
 */
export function initClosedTabs() {
  if (started) return;

  started = true;
  tabEventQueue = tabEventQueue.then(loadTabSnapshots).catch(reportError);
  chrome.tabs.onCreated.addListener(handleTabCreated);
  chrome.tabs.onUpdated.addListener(handleTabUpdated);
  chrome.tabs.onAttached.addListener(handleTabAttached);
  chrome.tabs.onReplaced.addListener(handleTabReplaced);
  chrome.tabs.onRemoved.addListener(handleTabRemoved);
}

/**
 * Records a newly opened tab.
 */
function handleTabCreated(tab: chrome.tabs.Tab) {
  if (tab.id !== undefined) queueTabSnapshot(createTabSnapshot(tab.id, tab));
}

/**
 * Refreshes the tracked details of a tab.
 */
function handleTabUpdated(tabId: number, _change: chrome.tabs.OnUpdatedInfo, tab: chrome.tabs.Tab) {
  queueTabSnapshot(createTabSnapshot(tabId, tab));
}

/**
 * Records the new window of a moved tab.
 */
function handleTabAttached(tabId: number, { newWindowId }: chrome.tabs.OnAttachedInfo) {
  queueTabEvent(async (snapshots) => {
    const snapshot = snapshots[tabId];
    if (!snapshot || snapshot.windowId === newWindowId) return;

    await saveTabSnapshots({ ...snapshots, [tabId]: { ...snapshot, windowId: newWindowId } });
  });
}

/**
 * Tracks the replacement tab and retires the old ID without reporting a close.
 */
function handleTabReplaced(addedTabId: number, removedTabId: number) {
  const replacement = chrome.tabs.get(addedTabId).catch(() => undefined);
  queueTabEvent(async (snapshots) => {
    const tab = await replacement;
    if (!tab && !snapshots[removedTabId]) return;

    const nextSnapshots = { ...snapshots };
    delete nextSnapshots[removedTabId];
    if (tab) nextSnapshots[addedTabId] = createTabSnapshot(addedTabId, tab);
    await saveTabSnapshots(nextSnapshots);
  });
}

/**
 * Removes the stored snapshot and reports the tab closing.
 */
function handleTabRemoved(tabId: number, { isWindowClosing }: chrome.tabs.OnRemovedInfo) {
  queueTabEvent(async (snapshots) => {
    const snapshot = snapshots[tabId];
    if (!snapshot) return;

    const nextSnapshots = { ...snapshots };
    delete nextSnapshots[tabId];
    await saveTabSnapshots(nextSnapshots);

    for (const listener of [...listeners]) {
      void notifyListener(listener, snapshot, { isWindowClosing });
    }
  });
}

/**
 * Preserves snapshots across worker restarts and queries open tabs on first startup.
 */
async function loadTabSnapshots() {
  const stored =
    await chrome.storage.session.get<Partial<Record<typeof STORAGE_KEY, TabSnapshots>>>(
      STORAGE_KEY,
    );
  const snapshots = stored[STORAGE_KEY];
  if (snapshots) {
    tabSnapshots = snapshots;
    return;
  }

  const openTabs = await chrome.tabs.query({});
  const initialSnapshots: TabSnapshots = {};
  for (const tab of openTabs) {
    if (tab.id === undefined) continue;
    initialSnapshots[tab.id] = createTabSnapshot(tab.id, tab);
  }
  await saveTabSnapshots(initialSnapshots);
}

/**
 * Stores an updated snapshot only when its tracked fields changed.
 */
function queueTabSnapshot(snapshot: TabSnapshot) {
  queueTabEvent(async (snapshots) => {
    const previous = snapshots[snapshot.id];
    if (previous && snapshotsMatch(previous, snapshot)) return;

    await saveTabSnapshots({ ...snapshots, [snapshot.id]: snapshot });
  });
}

/**
 * Applies tab events in order after the snapshots load.
 */
function queueTabEvent(update: (snapshots: TabSnapshots) => Promise<void>) {
  tabEventQueue = tabEventQueue
    .then(async () => {
      if (tabSnapshots) await update(tabSnapshots);
    })
    .catch(reportError);
}

/**
 * Isolates a listener's data and handles its synchronous or async failures.
 */
async function notifyListener(
  listener: TabClosedListener,
  snapshot: TabSnapshot,
  info: TabClosedInfo,
) {
  try {
    await listener({ ...snapshot }, { ...info });
  } catch (error) {
    reportError(error);
  }
}

/**
 * Keeps the in-memory snapshots in sync with successful storage writes.
 */
async function saveTabSnapshots(snapshots: TabSnapshots) {
  await chrome.storage.session.set({ [STORAGE_KEY]: snapshots });
  tabSnapshots = snapshots;
}

/**
 * Copies the tab properties available to closed tab listeners.
 */
function createTabSnapshot(
  id: number,
  { windowId, url, title, favIconUrl, pinned, incognito, openerTabId }: chrome.tabs.Tab,
) {
  return { id, windowId, url, title, favIconUrl, pinned, incognito, openerTabId };
}

/**
 * Compares a new snapshot with the last saved tab details.
 */
function snapshotsMatch(previous: TabSnapshot, snapshot: TabSnapshot) {
  const fields = Object.keys(snapshot) as (keyof TabSnapshot)[];
  return fields.every((field) => previous[field] === snapshot[field]);
}

/**
 * Reports failures from background work and listeners.
 */
function reportError(error: unknown) {
  console.error('closed-tabs:', error);
}
