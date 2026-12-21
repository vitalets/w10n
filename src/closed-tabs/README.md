# Closed Tabs

## Key behavior

Receive the last known details of a tab when it closes, even if the close wakes a suspended service
worker.

## Install or update with agent

Give your agent the prompt:

```text
Incorporate the `closed-tabs` module into the current project using the source at:
https://github.com/vitalets/w10n/tree/main/src/closed-tabs.

1. Check whether the project already contains the module.
   Look under `src/w10n/` first.
2. Read the upstream module’s `README.md` for usage examples and guidance.
   From the upstream `index.ts`, follow relative imports and re-exports
   recursively to identify the required TypeScript files. Skip `test/`.
3. If the module is missing, copy those files into `src/w10n/closed-tabs/`
   relative to the project root, preserving paths within the module.
4. If the module is already present, compare the upstream and local files
   and check how the project uses the module.
   Merge compatible upstream changes while preserving local customizations.
   If you find a conflict or breaking change, explain the impact
   and ask me how to proceed before making changes.
```

## Listen for closed tabs

Set up the module at service-worker startup before awaiting other work. Register your listener
synchronously so it can receive the event that woke the worker.

```ts
import { initClosedTabs, onTabClosed } from './w10n/closed-tabs';

initClosedTabs();

onTabClosed.addListener((tab, { isWindowClosing }) => {
  // ...
});
```

`initClosedTabs()` returns immediately after registering the Chrome listeners. The module loads
snapshots in the background and processes any queued tab events in order once they are ready.

Use `onTabClosed.removeListener(listener)` with the original callback to unsubscribe. Adding the same
callback twice registers it once. Removing an unregistered callback has no effect.

## Event data

The listener receives a snapshot with `id`, `windowId`, `pinned`, `incognito`, and the optional fields
`url`, `title`, `favIconUrl`, and `openerTabId`. The second argument contains `isWindowClosing`, which
is true when Chrome reports that the tab closed with its window.

The module tracks every tab Chrome exposes to the extension, including pinned tabs, incognito tabs,
and extension pages. It emits an event only for a tab with a known snapshot. A tab ID replaced
during prerendering produces no close event.

## Requirements

Use the module in a Manifest V3 service worker. Declare the `storage` permission for
`chrome.storage.session`. Session storage retains snapshots of open tabs across worker suspensions
and clears them when the browser restarts or the extension is disabled, reloaded, or updated.
[Chrome Storage API](https://developer.chrome.com/docs/extensions/reference/api/storage)

Chrome exposes `url`, `title`, and `favIconUrl` with the `tabs` permission or matching host
permissions. [Chrome Tabs API](https://developer.chrome.com/docs/extensions/reference/api/tabs)

## Error handling

If loading or saving the initial snapshots fails, the module logs the error and skips tab events
for that worker run. Later snapshot write failures are logged and leave the last saved snapshots in
place. A close event is delivered after its snapshot is removed from storage.

Listeners can be async. The module logs thrown errors and rejected promises and continues delivering
events to the other listeners.
