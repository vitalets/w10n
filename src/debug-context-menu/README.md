# Debug Context Menu

Turn labeled development commands into a DEBUG submenu in the extension toolbar
action, with automatic click handling.

## Install or update with agent

Give your agent the prompt:

```text
Incorporate the `debug-context-menu` module into the current project using the source at:
https://github.com/vitalets/w10n/tree/main/src/debug-context-menu.

1. Check whether the project already contains the module. Look under `src/w10n/` first.
2. Read the upstream module’s `README.md` for usage examples and guidance.
   Starting from the upstream `index.ts`, recursively follow relative imports
   and re-exports to identify the required TypeScript files. Skip `test/`.
3. If the module is missing, copy those files into `src/w10n/<module>/`
   relative to the project root, preserving their paths within the module.
4. If the module is already present, compare the upstream and local files
   and check how the project uses the module.
   Merge compatible upstream changes while preserving local customizations.
   If you find a conflict or breaking change, explain the impact
   and ask me how to proceed before making changes.
```

## Usage

```ts
import { createDebugContextMenu } from './w10n/debug-context-menu';

// ...

if (import.meta.env.MODE === 'development') {
  await createDebugContextMenu([
    {
      title: 'Show Welcome',
      run: () => {
        // ...
      },
    },
  ]);
}
```

Each command has a `title` and a `run` callback. Callbacks may be synchronous or
asynchronous and may return any value. Use an arrow callback when calling an
object's method to preserve its receiver.

## Permissions

Declare the `contextMenus` permission and use a Manifest V3 service worker.
The Promise form of `chrome.contextMenus.remove()` requires Chrome 123 or newer.
Call the function once, synchronously during worker initialization, so its click
listener is registered before any asynchronous work. The caller controls whether
the menu is enabled in development; this module has no build-tool dependency.

## Lifecycle and errors

The returned promise resolves after menu registration finishes. Item IDs are
generated from array positions under the reserved `w10n-debug` prefix; consumers
must not use that prefix for other items. Registration replaces only this submenu
and its children, removing stale commands after a worker restart. An empty array
removes the submenu. Other extension items remain untouched.

A missing previous submenu is expected. If creating the new menu fails, the
promise rejects and its click listener is removed. A partially created submenu
may remain until the next worker startup. Command errors are not suppressed;
consumers should handle them in their callbacks if needed. Repeated calls within
the same worker are not supported.
