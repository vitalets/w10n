/**
 * Verifies the tab details and events available to closed tab listeners.
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createSessionStorage, createTab, installChrome } from './helpers';

beforeEach(() => vi.resetModules());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('reports the last tab details after navigation', async () => {
  const initialTab = createTab(1, { url: 'https://example.com/foo', title: 'foo' });
  const tabs = installChrome([initialTab]);
  const { initClosedTabs, tabClosed } = await subscribeToClosedTabs();
  initClosedTabs();

  tabs.onUpdated.emit(
    1,
    { status: 'complete' },
    {
      ...initialTab,
      url: 'https://example.com/bar',
      title: 'bar',
      favIconUrl: 'https://example.com/bar.png',
    },
  );
  tabs.onRemoved.emit(1, { windowId: 1, isWindowClosing: false });

  await vi.waitFor(() =>
    expect(tabClosed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        url: 'https://example.com/bar',
        title: 'bar',
        favIconUrl: 'https://example.com/bar.png',
      }),
      { isWindowClosing: false },
    ),
  );
});

test('reports a new tab in the window it moved to', async () => {
  const tabs = installChrome();
  const { initClosedTabs, tabClosed } = await subscribeToClosedTabs();
  initClosedTabs();

  tabs.onCreated.emit(createTab(1, { windowId: 1, pinned: true, incognito: true, openerTabId: 3 }));
  tabs.onAttached.emit(1, { newWindowId: 2, newPosition: 0 });
  tabs.onRemoved.emit(1, { windowId: 2, isWindowClosing: false });

  await vi.waitFor(() =>
    expect(tabClosed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        id: 1,
        windowId: 2,
        pinned: true,
        incognito: true,
        openerTabId: 3,
      }),
      { isWindowClosing: false },
    ),
  );
});

test('reports when the tab closes with its window', async () => {
  const tabs = installChrome([createTab(1)]);
  const { initClosedTabs, tabClosed } = await subscribeToClosedTabs();
  initClosedTabs();

  tabs.onRemoved.emit(1, { windowId: 1, isWindowClosing: true });

  await vi.waitFor(() =>
    expect(tabClosed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1 }), {
      isWindowClosing: true,
    }),
  );
});

test('reports only the replacement when a replaced tab closes', async () => {
  const tabs = installChrome([createTab(1, { title: 'foo' })]);
  tabs.get.mockResolvedValue(createTab(2, { title: 'bar' }));
  const { initClosedTabs, tabClosed } = await subscribeToClosedTabs();
  initClosedTabs();

  tabs.onReplaced.emit(2, 1);
  tabs.onRemoved.emit(1, { windowId: 1, isWindowClosing: false });
  tabs.onRemoved.emit(2, { windowId: 1, isWindowClosing: false });

  await vi.waitFor(() =>
    expect(tabClosed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 2, title: 'bar' }),
      { isWindowClosing: false },
    ),
  );
});

test('reports the tab whose close wakes the worker', async () => {
  const session = createSessionStorage();
  installChrome([createTab(1, { title: 'foo' })], session);
  const firstWorker = await import('../index');
  firstWorker.initClosedTabs();
  await vi.waitFor(() => expect(session.set).toHaveBeenCalledOnce());

  vi.resetModules();
  const tabs = installChrome([], session);
  const { initClosedTabs, tabClosed } = await subscribeToClosedTabs();
  initClosedTabs();
  tabs.onRemoved.emit(1, { windowId: 1, isWindowClosing: false });

  await vi.waitFor(() =>
    expect(tabClosed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 1, title: 'foo' }),
      { isWindowClosing: false },
    ),
  );
});

test('delays close events while startup continues', async () => {
  const session = createSessionStorage();
  let finishRead!: () => void;
  const pendingRead = new Promise<Record<string, unknown>>((resolve) => {
    finishRead = () => resolve({});
  });
  session.get.mockReturnValueOnce(pendingRead);
  const tabs = installChrome([createTab(1)], session);
  const { initClosedTabs, tabClosed } = await subscribeToClosedTabs();

  expect(initClosedTabs()).toBeUndefined();
  tabs.onRemoved.emit(1, { windowId: 1, isWindowClosing: false });
  await vi.waitFor(() => expect(session.get).toHaveBeenCalledOnce());
  expect(tabClosed).not.toHaveBeenCalled();

  finishRead();

  await vi.waitFor(() =>
    expect(tabClosed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1 }), {
      isWindowClosing: false,
    }),
  );
});

test('skips a closed tab with no known snapshot', async () => {
  const tabs = installChrome([createTab(2)]);
  const { initClosedTabs, tabClosed } = await subscribeToClosedTabs();
  initClosedTabs();
  tabs.onRemoved.emit(1, { windowId: 1, isWindowClosing: false });
  tabs.onRemoved.emit(2, { windowId: 1, isWindowClosing: false });

  await vi.waitFor(() =>
    expect(tabClosed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 2 }), {
      isWindowClosing: false,
    }),
  );
});

test('skips saving a tab whose snapshot is unchanged', async () => {
  const session = createSessionStorage();
  const tab = createTab(1);
  const tabs = installChrome([tab], session);
  const { initClosedTabs, tabClosed } = await subscribeToClosedTabs();
  initClosedTabs();

  tabs.onUpdated.emit(1, { audible: true }, { ...tab, audible: true });
  tabs.onRemoved.emit(1, { windowId: 1, isWindowClosing: false });

  await vi.waitFor(() => expect(tabClosed).toHaveBeenCalledOnce());
  expect(session.set).toHaveBeenCalledTimes(2);
});

test('delivers once to a listener registered twice', async () => {
  const tabs = installChrome([createTab(1)]);
  const { initClosedTabs, onTabClosed, tabClosed } = await subscribeToClosedTabs();
  onTabClosed.addListener(tabClosed);
  initClosedTabs();

  tabs.onRemoved.emit(1, { windowId: 1, isWindowClosing: false });

  await vi.waitFor(() => expect(tabClosed).toHaveBeenCalledOnce());
});

test('stops delivering events to a removed listener', async () => {
  const tabs = installChrome([createTab(1)]);
  const { initClosedTabs, onTabClosed, tabClosed } = await subscribeToClosedTabs();
  const removedListener = vi.fn();
  onTabClosed.addListener(removedListener);
  onTabClosed.removeListener(removedListener);
  initClosedTabs();

  tabs.onRemoved.emit(1, { windowId: 1, isWindowClosing: false });

  await vi.waitFor(() => expect(tabClosed).toHaveBeenCalledOnce());
  expect(removedListener).not.toHaveBeenCalled();
});

test('delivers events despite thrown errors and rejected promises in listeners', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const tabs = installChrome([createTab(1)]);
  const { initClosedTabs, onTabClosed } = await import('../index');
  const tabClosed = vi.fn();
  onTabClosed.addListener(() => {
    throw new Error('foo');
  });
  onTabClosed.addListener(() => Promise.reject(new Error('bar')));
  onTabClosed.addListener(tabClosed);
  initClosedTabs();

  tabs.onRemoved.emit(1, { windowId: 1, isWindowClosing: false });

  await vi.waitFor(() => expect(errors).toHaveBeenCalledTimes(2));
  expect(tabClosed).toHaveBeenCalledOnce();
});

test('logs a failure to load the initial snapshots', async () => {
  const loggedError = vi.spyOn(console, 'error').mockImplementation(() => {});
  const session = createSessionStorage();
  const storageError = new Error('Storage unavailable');
  session.get.mockRejectedValue(storageError);
  installChrome([], session);
  const { initClosedTabs } = await import('../index');

  initClosedTabs();

  await vi.waitFor(() => expect(loggedError).toHaveBeenCalledWith('closed-tabs:', storageError));
});

/**
 * Loads a worker's module with a listener for observing closed tab events.
 */
async function subscribeToClosedTabs() {
  const { initClosedTabs, onTabClosed } = await import('../index');
  const tabClosed = vi.fn();
  onTabClosed.addListener(tabClosed);
  return { initClosedTabs, onTabClosed, tabClosed };
}
